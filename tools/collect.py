"""Hourly collector for the LoanSharks clan site. Standard library only.

Reads Wise Old Man and RuneProfile, writes data/site.json (what the pages load)
and data/state.json (what the next run needs). Every section keeps its last good
copy, so one failed request never blanks the site.

Optional environment variables:
  WOM_API_KEY     raises the Wise Old Man limit (the collector keeps its own pace)
  WOM_GROUP_CODE  group verification code; asks WOM once a day to refresh members
  BACKFILL        requests per run spent filling in past months (default 120)
  BOSSES          regular bosses refreshed per run, three requests each (default 12); up to twice as many while some have no figures
  SKILL_READS     skills refreshed per run, one request each (default 8); all 24 while any is missing
  RP_ACCOUNTS     known RuneProfile accounts refreshed per run, two requests each (default 40); new ones are always read
"""
import calendar, json, os, re, sys, threading, time, traceback
import urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CFG = json.loads((ROOT / "config.json").read_text(encoding="utf8"))
NOW = datetime.now(timezone.utc)
UA = "osrs-clan-site/1.0"
KC = CFG["raids"] + CFG["waves"]   # what the Shark Score counts
HOURLY = KC + CFG["skilling"] + CFG["clues"]
EVERY = HOURLY + CFG["bosses"]
CORE = ["ehb", "ehp", "collections_logged", "overall"]
# RuneProfile activity shown on the pages
SHOWN = "valuable_drop,new_item_obtained,combat_achievement_tier_reached,achievement_diary_tier_completed,maxed,level_up"
# In the order of the in-game skills tab: three columns, read across
SKILLS = ["attack", "hitpoints", "mining", "strength", "agility", "smithing", "defence", "herblore", "fishing",
          "ranged", "thieving", "cooking", "prayer", "crafting", "firemaking", "magic", "fletching", "woodcutting",
          "runecrafting", "slayer", "farming", "construction", "hunter", "sailing"]
TIERS = ["Easy", "Medium", "Hard", "Elite", "Master", "Grandmaster"]


class Api:
    """One host, one request at a time, with a fixed gap between requests."""

    def __init__(self, base, gap, headers=None):
        self.base, self.gap, self.last, self.count = base, gap, 0.0, 0
        self.headers = {"User-Agent": UA, "Accept": "application/json", **(headers or {})}

    def get(self, path, body=None, **query):
        url = self.base + path + ("?" + urllib.parse.urlencode(query) if query else "")
        for attempt in range(4):
            time.sleep(max(0, self.last + self.gap - time.monotonic()))
            self.last = time.monotonic()
            self.count += 1
            headers = dict(self.headers)
            data = None
            if body is not None:
                data = json.dumps(body).encode()
                headers["Content-Type"] = "application/json"
            try:
                with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=45) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                if e.code != 429 and e.code < 500:
                    raise
                wait = e.headers.get("ratelimit-reset") or e.headers.get("retry-after") or ""
                pause = min(90, int(wait)) if wait.isdigit() else 15 * (attempt + 1)
                error = e
            except (urllib.error.URLError, TimeoutError) as e:
                pause, error = 10 * (attempt + 1), e
            if attempt < 3:
                time.sleep(pause + 1)
        raise error


wom_headers = {"x-api-key": os.environ["WOM_API_KEY"]} if os.environ.get("WOM_API_KEY") else {}
WOM = Api("https://api.wiseoldman.net/v2", 3.4, wom_headers)
RP = Api("https://api.runeprofile.com/v1", 2.3)
GROUP = f"/groups/{CFG['womGroup']}"


def key(name):
    return re.sub(r"[\s_\-\u00a0]+", " ", name).strip().lower()


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(text):
    """Both APIs use UTC. RuneProfile leaves the zone off, so the fraction and zone are dropped here."""
    return datetime.fromisoformat(text[:19]).replace(tzinfo=timezone.utc)


def load(name, default):
    try:
        return json.loads((DATA / name).read_text(encoding="utf8"))
    except FileNotFoundError:
        return default


def save(name, value):
    path = DATA / name
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
    temp.replace(path)


def step(label, fn, failures):
    try:
        fn()
    except Exception as e:  # keep the last good copy of this section
        failures.append(label)
        print(f"! {label}: {e}", file=sys.stderr)
        if not isinstance(e, (urllib.error.URLError, TimeoutError)):
            traceback.print_exc()


def gained(metric, start, end):
    rows = WOM.get(GROUP + "/gained", metric=metric, startDate=iso(start), endDate=iso(end), limit=500)
    return {key(r["player"]["displayName"]): round(r["data"]["gained"], 2) for r in rows if r["data"]["gained"] > 0}


def boss_queue(w, limit):
    """Regular bosses to read this run: any without figures for this month first, then the longest unread."""
    read = w.get("read", {})
    month = w.get("month", {}) if w.get("month", {}).get("label") == NOW.strftime("%Y-%m") else {}
    missing = [m for m in CFG["bosses"] if m not in w.get("now", {}) or m not in month]
    rest = sorted((m for m in CFG["bosses"] if m not in missing), key=lambda m: read.get(m, ""))
    return (missing[: limit * 2] + rest)[: max(limit, min(len(missing), limit * 2))]


def skill_queue(w, limit):
    """Skills to read this run: all of them while any is missing, otherwise the longest unread."""
    have, read = w.get("skills", {}), w.get("skillsRead", {})
    if any(s not in have for s in SKILLS):
        return SKILLS
    return sorted(SKILLS, key=lambda s: read.get(s, ""))[:limit]


def month_range(label):
    year, month = map(int, label.split("-"))
    start = datetime(year, month, 1, tzinfo=timezone.utc)
    return start, start.replace(day=calendar.monthrange(year, month)[1]) + timedelta(days=1)


def collect_wom(state, failures):
    w = state.setdefault("wom", {})
    this_month = NOW.strftime("%Y-%m")

    def refresh_members():
        code = os.environ.get("WOM_GROUP_CODE")
        today = NOW.strftime("%Y-%m-%d")
        if code and w.get("refreshed") != today:
            print("WOM refresh:", WOM.get(GROUP + "/update-all", body={"verificationCode": code}).get("message"))
            w["refreshed"] = today

    def group():
        g = WOM.get(GROUP)
        w["members"] = [{
            "name": m["player"]["displayName"], "role": m["role"], "type": m["player"]["type"],
            "joined": (m.get("clientSyncJoinedAt") or m["createdAt"])[:10],
            "updated": m["player"]["updatedAt"], "exp": m["player"]["exp"],
        } for m in g["memberships"]]
        w["roles"] = [r["role"] for r in sorted(g["roleOrders"], key=lambda r: r["index"])]

    def feed():
        w["achievements"] = [{"p": a["player"]["displayName"], "t": a["createdAt"], "name": a["name"], "metric": a["metric"]}
                             for a in WOM.get(GROUP + "/achievements", limit=50)]
        w["joins"] = [{"p": a["player"]["displayName"], "t": a["createdAt"]}
                      for a in WOM.get(GROUP + "/activity", limit=50) if a["type"] == "joined"]

    def hiscores(metric):
        rows = WOM.get(GROUP + "/hiscores", metric=metric, limit=500)
        field = {"ehb": "value", "ehp": "value", "collections_logged": "score", "overall": "experience"}.get(metric, "score" if metric.startswith("clue_") else "kills")
        values = {key(r["player"]["displayName"]): round(r["data"][field], 1) for r in rows if r["data"][field] > 0}
        w.setdefault("now", {})[metric] = values
        if metric == "overall":
            w["totalLevel"] = {key(r["player"]["displayName"]): r["data"]["level"] for r in rows if r["data"]["level"] > 0}

    def skill(name):
        rows = WOM.get(GROUP + "/hiscores", metric=name, limit=500)
        w.setdefault("skills", {})[name] = {key(r["player"]["displayName"]): [r["data"]["level"], r["data"]["experience"]]
                                            for r in rows if r["data"]["experience"] >= 0}
        w.setdefault("skillsRead", {})[name] = iso(datetime.now(timezone.utc))

    def window(name, label, metric, start):
        box = w.setdefault(name, {})
        if box.get("label") != label:  # a new month or year starts empty
            box.clear()
            box["label"] = label
        box[metric] = gained(metric, start, NOW)

    def competitions():
        """The group's competitions, plus any outside the group listed under extraCompetitions in config.json."""
        known = w.setdefault("comps", {})
        listed = WOM.get(GROUP + "/competitions", limit=50)
        ids = {str(c["id"]) for c in listed}
        for extra in CFG.get("extraCompetitions", []):
            if str(extra) not in ids and not known.get(str(extra), {}).get("final"):
                listed.append(WOM.get(f"/competitions/{extra}"))
        for c in listed:
            cid, ended = str(c["id"]), parse(c["endsAt"]) < NOW
            old = known.get(cid)
            if old and old.get("final"):
                continue
            entry = {k: c[k] for k in ("id", "title", "metric")} | {"start": c["startsAt"], "end": c["endsAt"]}
            if parse(c["startsAt"]) < NOW:
                full = c if "participations" in c else WOM.get(f"/competitions/{cid}")
                rows = sorted(((p["player"]["displayName"], p["progress"]["gained"]) for p in full["participations"]
                               if p["progress"]["gained"] > 0), key=lambda r: -r[1])
                entry |= {"rows": rows, "entered": len(full["participations"]),
                          "total": sum(r[1] for r in rows), "final": ended}
            known[cid] = entry

    def records():
        today = NOW.strftime("%Y-%m-%d")
        if w.get("recordsDay") == today:
            return
        found = {}
        for metric in ["ehb", "chambers_of_xeric", "theatre_of_blood", "tombs_of_amascut", "the_fractured_archive"]:
            found[metric] = {}
            for period in ["day", "week", "month"]:
                rows = WOM.get(GROUP + "/records", metric=metric, period=period, limit=3)
                found[metric][period] = [[r["player"]["displayName"], round(r["value"], 1), r["updatedAt"][:10]] for r in rows]
        w["records"], w["recordsDay"] = found, today

    def backfill():
        """Finished months never change, so each is fetched once and kept."""
        budget = int(os.environ.get("BACKFILL", 120))
        months = w.setdefault("months", {})
        labels = [f"{NOW.year}-{m:02d}" for m in range(NOW.month - 1, 0, -1)]
        if NOW.month == 1:
            labels = [f"{NOW.year - 1}-12"]
        for metrics in (KC + CORE, CFG["skilling"] + CFG["clues"], CFG["bosses"]):
            for label in labels:
                for metric in metrics:
                    if metric in months.get(label, {}):
                        continue
                    if budget <= 0:
                        return
                    budget -= 1
                    values = gained(metric, *month_range(label))
                    months.setdefault(label, {})[metric] = values

    step("member refresh", refresh_members, failures)
    step("members", group, failures)
    step("milestones", feed, failures)
    month_start = datetime(NOW.year, NOW.month, 1, tzinfo=timezone.utc)
    queue = boss_queue(w, int(os.environ.get("BOSSES", 12)))
    for metric in HOURLY + CORE + queue:
        before = len(failures)
        step(f"totals {metric}", lambda: hiscores(metric), failures)
        step(f"month {metric}", lambda: window("month", this_month, metric, month_start), failures)
        step(f"year {metric}", lambda: window("year", str(NOW.year), metric, datetime(NOW.year, 1, 1, tzinfo=timezone.utc)), failures)
        if len(failures) == before:
            w.setdefault("read", {})[metric] = iso(datetime.now(timezone.utc))
    for name in skill_queue(w, int(os.environ.get("SKILL_READS", 8))):
        step(f"skill {name}", lambda: skill(name), failures)
    step("week ehb", lambda: window("week", "week", "ehb", NOW - timedelta(days=7)), failures)
    step("competitions", competitions, failures)
    step("records", records, failures)
    step("past months", backfill, failures)


def collect_rp(state, failures):
    r = state.setdefault("rp", {"accounts": {}, "feed": []})

    def roster():
        names, types, cursor = [], {}, None
        while True:
            page = RP.get(f"/clans/{CFG['clan']}", limit=100, **({"cursor": cursor} if cursor else {}))
            names += [m["username"] for m in page["members"]]
            types |= {key(m["username"]): m["accountType"]["key"] for m in page["members"]}
            cursor = page.get("nextCursor")
            if not page.get("hasMore") or not cursor:
                break
        r["roster"], r["types"] = names, types

    def feed():
        rows, cursor = [], None
        newest = r["feed"][0]["createdAt"] if r["feed"] else ""
        for _ in range(4):
            page = RP.get(f"/clans/{CFG['clan']}/activities", limit=50, **({"cursor": cursor} if cursor else {}))
            rows += page["activities"]
            cursor = page.get("nextCursor")
            if not cursor or rows[-1]["createdAt"] < newest:
                break
        seen = {}
        for a in rows + r["feed"]:
            seen.setdefault((a["account"]["username"], a["type"], a["createdAt"]), a)
        r["feed"] = sorted(seen.values(), key=lambda a: a["createdAt"], reverse=True)[:400]

    def accounts():
        """New accounts first, then anyone just active, then the longest unread."""
        active = {}
        for a in r["feed"]:
            active.setdefault(key(a["account"]["username"]), parse(a["createdAt"]))
        def order(name):
            old = r["accounts"].get(key(name))
            if not old or "feed" not in old:
                return (0, "")
            changed = key(name) in active and active[key(name)] > parse(old["read"])
            return (1 if changed else 2, old["read"])
        failed = 0
        roster = sorted(r.get("roster", []), key=order)
        new = sum("feed" not in r["accounts"].get(key(n), {}) for n in roster)
        for name in roster[: max(new, int(os.environ.get("RP_ACCOUNTS", 40)))]:
            try:
                path = "/accounts/" + urllib.parse.quote(name)
                a, own = RP.get(path), RP.get(path + "/activities", limit=50, activityTypes=SHOWN)["activities"]
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    continue
                failed += 1
                if failed > 2:
                    raise
                continue
            done = {t["name"]: (t["completed"], t["total"]) for t in a["combatAchievements"]}
            r["accounts"][key(name)] = {
                "name": a["username"], "read": iso(datetime.now(timezone.utc)), "updated": a["updatedAt"],
                "ca": [done[t][0] for t in TIERS], "caTotal": [done[t][1] for t in TIERS],
                "log": [a["collectionLog"]["obtained"], a["collectionLog"]["total"]],
                "quests": [a["quests"]["earnedPoints"], a["quests"]["totalPoints"]],
                "diaries": [sum(d["completed"] for d in a["achievementDiaries"]), sum(d["total"] for d in a["achievementDiaries"])],
                "feed": own,
            }

    step("RuneProfile members", roster, failures)
    step("RuneProfile feed", feed, failures)
    step("RuneProfile accounts", accounts, failures)


def collect_discord(state, failures):
    def counts():
        d = Api("https://discord.com/api/v10", 0).get(f"/invites/{CFG['discord']['invite']}", with_counts="true")
        if d["guild"]["id"] != CFG["discord"]["server"]:
            raise ValueError("the Discord invite now leads to a different server")
        state["discord"] = {"members": d["approximate_member_count"], "online": d["approximate_presence_count"],
                            "url": f"https://discord.gg/{CFG['discord']['invite']}"}

    step("Discord", counts, failures)


def combat_achievements(account):
    """Points are 1 to 6 per task by tier. A tier is earned at the points total of it and every tier below."""
    points = sum((i + 1) * n for i, n in enumerate(account["ca"]))
    tier, threshold = -1, 0
    for i, total in enumerate(account["caTotal"]):
        threshold += (i + 1) * total
        if points >= threshold:
            tier = i
    return {"done": account["ca"], "total": account["caTotal"], "points": points, "tier": tier}


def account_type(wom, runeprofile):
    """Wise Old Man can't tell group ironmen from regular accounts, so RuneProfile settles those."""
    if wom != "regular" or not runeprofile:
        return wom
    if "group" in runeprofile:
        return "group"
    return {"ironman": "ironman", "hardcore_ironman": "hardcore", "ultimate_ironman": "ultimate"}.get(runeprofile, wom)


def event_points(comps, label):
    """Points from each competition's standings, live while it runs, in the month it ends.
    Twelve hours are taken off the end, so one that closes on the last night of a month in the US stays in that month."""
    rules, points = CFG["score"]["events"], {}
    for c in comps.values():
        if not c.get("rows") or iso(parse(c["end"]) - timedelta(hours=12))[:7] != label:
            continue
        for i, (name, _) in enumerate(c["rows"]):
            points[key(name)] = points.get(key(name), 0) + (rules["places"][i] if i < len(rules["places"]) else rules["tookPart"])
    return points


def scores(box, comps, label):
    """Shark Score parts in order: PvM, raids and waves, collection log, skilling, events."""
    s, out = CFG["score"], {}
    events = event_points(comps, label)
    names = set(events).union(*[box.get(m, {}) for m in KC + CORE])
    per = s["raids"]["perKc"]
    for n in names:
        got = lambda m: box.get(m, {}).get(n, 0)
        parts = [
            min(s["pvm"]["max"], got("ehb") * s["pvm"]["perEhb"]),
            min(s["raids"]["max"], sum(got(m) * per.get(m, per["default"]) for m in KC)),
            min(s["log"]["max"], got("collections_logged") * s["log"]["perSlot"]),
            min(s["skilling"]["max"], got("ehp") * s["skilling"]["perEhp"]),
            min(s["events"]["max"], events.get(n, 0)),
        ]
        parts = [round(p, 1) for p in parts]
        if sum(parts) > 0:
            out[n] = parts
    return out


def build_feed(state):
    """The clan feed joined with each account's own history, newest first."""
    out, seen = [], set()
    own = [dict(a, account={"username": acc["name"]}) for acc in state["rp"].get("accounts", {}).values() for a in acc.get("feed", [])]
    for a in state["rp"]["feed"] + own:
        mark = (key(a["account"]["username"]), a["type"], a["createdAt"])
        if mark in seen:
            continue
        seen.add(mark)
        p, kind, d, e = a["account"]["username"], a["type"], a["data"], a.get("enriched") or {}
        item = {"p": p, "t": iso(parse(a["createdAt"]))}
        if kind in ("valuable_drop", "new_item_obtained"):
            item |= {"k": "drop" if kind == "valuable_drop" else "log", "item": d["itemId"], "text": e.get("itemName", "an item")}
            if kind == "valuable_drop":
                item["gp"] = d["value"]
        elif kind == "combat_achievement_tier_reached" and 1 <= d["tierId"] <= len(TIERS):
            tier = TIERS[d["tierId"] - 1]
            item |= {"k": "ca", "tier": tier, "text": f"{tier} combat achievements"}
        elif kind == "achievement_diary_tier_completed":
            item |= {"k": "milestone", "icon": "diary", "text": " ".join(v for v in [e.get("areaName"), e.get("tierName")] if v) + " diary"}
        elif kind == "maxed":
            item |= {"k": "milestone", "icon": "overall", "text": "maxed their account"}
        elif kind == "level_up" and d["level"] >= 99:
            item |= {"k": "milestone", "icon": d["name"].lower(), "text": f"{d['level']} {d['name']}"}
        else:
            continue
        out.append(item)
    out += [{"p": a["p"], "t": a["t"], "k": "milestone", "icon": a["metric"], "text": a["name"]} for a in state["wom"].get("achievements", [])]
    out += [{"p": a["p"], "t": a["t"], "k": "join", "text": "joined the clan"} for a in state["wom"].get("joins", [])]
    out.sort(key=lambda a: a["t"], reverse=True)
    merged = []
    for a in out:  # a valuable drop that also filled a log slot is one line
        twin = next((b for b in merged[-8:] if a["k"] in ("drop", "log") and b["k"] in ("drop", "log") and a["k"] != b["k"]
                     and a["p"] == b["p"] and a["item"] == b["item"]
                     and abs((parse(a["t"]) - parse(b["t"])).total_seconds()) < 180), None)
        if twin:
            twin["gp"] = twin.get("gp") or a.get("gp")
            twin["k"], twin["slot"] = "drop", True
        else:
            merged.append(a)
    return merged


def player_feed(rows, month):
    """The latest of each sort, plus every drop this month worth 10M or more, so a purple isn't pushed out by log slots."""
    items, news = [a for a in rows if "item" in a], [a for a in rows if "item" not in a]
    return [a for i, a in enumerate(items) if i < 12 or ((a.get("gp") or 0) >= 1e7 and a["t"][:7] == month)] + news[:8]


def clan_feed(rows):
    """The newest 50 of each kind, so every Home filter has something to show."""
    counts, out = {}, []
    for a in rows:
        counts[a["k"]] = counts.get(a["k"], 0) + 1
        if counts[a["k"]] <= 50:
            out.append(a)
    return out


def fetch_item_icons(feed):
    folder = DATA / "items"
    folder.mkdir(exist_ok=True)
    for item in sorted({a["item"] for a in feed if "item" in a}):
        path = folder / f"{item}.png"
        if path.exists():
            continue
        try:
            request = urllib.request.Request(f"https://static.runelite.net/cache/item/icon/{item}.png", headers={"User-Agent": UA})
            with urllib.request.urlopen(request, timeout=20) as r:
                image = r.read()
            if image.startswith(b"\x89PNG"):
                path.write_bytes(image)
        except OSError:
            pass  # the page falls back to a generic icon


def build(state, failures):
    w, rp = state["wom"], state["rp"]
    comps = w.get("comps", {})
    label = NOW.strftime("%Y-%m")
    month = w.get("month", {}) if w.get("month", {}).get("label") == label else {}
    year = w.get("year", {}) if w.get("year", {}).get("label") == str(NOW.year) else {}
    current = scores(month, comps, label)
    pick = lambda box, n: {m: box[m][n] for m in EVERY + CORE if n in box.get(m, {})}
    rows = build_feed(state)
    by_player = {}
    for a in rows:
        by_player.setdefault(key(a["p"]), []).append({k: v for k, v in a.items() if k != "p"})
    players = []
    for m in w["members"]:
        n = key(m["name"])
        p = dict(m, now=pick(w.get("now", {}), n), month=pick(month, n), year=pick(year, n),
                 week=w.get("week", {}).get("ehb", {}).get(n, 0), score=current.get(n))
        skills = w.get("skills", {})
        p["skills"] = [skills.get(s, {}).get(n) for s in SKILLS]
        p["totalLevel"] = w.get("totalLevel", {}).get(n)
        p["type"] = account_type(m["type"], rp.get("types", {}).get(n))
        p["feed"] = player_feed(by_player.get(n, []), label)
        a = rp["accounts"].get(n)
        if a and (sum(a["ca"]) or a["log"][0]):  # linked but never synced reads as all zeroes
            p["rp"] = {"ca": combat_achievements(a), "log": a["log"], "quests": a["quests"], "diaries": a["diaries"], "updated": iso(parse(a["updated"]))}
        players.append(p)
    display = {key(m["name"]): m["name"] for m in w["members"]}
    total = lambda box: {m: round(sum(box[m].values())) for m in EVERY if m in box}   # one not read yet is left out
    months = {}
    for past, box in sorted(w.get("months", {}).items()):
        if all(m in box for m in KC + CORE):
            top = sorted(((sum(v), n) for n, v in scores(box, comps, past).items() if n in display), reverse=True)[:3]
            months[past] = {"kc": total(box), "top": [[display[n], round(s, 1)] for s, n in top]}
    months[label] = {"kc": total(month), "current": True}
    feed = clan_feed(rows)
    fetch_item_icons(feed + [a for p in players for a in p["feed"]])
    fresh = sum(1 for m in w["members"] if m["updated"] and NOW - parse(m["updated"]) < timedelta(days=7))
    site = {
        "generated": iso(NOW), "discord": state.get("discord"), "late": failures, "clan": CFG["clan"], "group": CFG["womGroup"], "fresh": fresh,
        "raids": CFG["raids"], "waves": CFG["waves"], "bosses": CFG["bosses"], "skilling": CFG["skilling"], "clues": CFG["clues"], "skills": SKILLS, "scoreRules": CFG["score"], "roles": w.get("roles", []),
        "players": players, "months": months, "year": {"label": str(NOW.year), "kc": total(year)},
        "allTime": total(w.get("now", {})), "feed": feed, "records": w.get("records", {}),
        "events": sorted(comps.values(), key=lambda c: c["start"], reverse=True),
    }
    save("site.json", site)
    # The same stats as a script, for opening index.html straight from the folder.
    (DATA / "site.js").write_text("window.SITE_DATA=" + (DATA / "site.json").read_text(encoding="utf8") + ";\n", encoding="utf8")


def main():
    DATA.mkdir(exist_ok=True)
    state, failures = load("state.json", {}), []
    if sys.argv[1:] == ["build"]:  # rebuild site.json from saved data, with no requests
        return build(state, failures)
    threads = [threading.Thread(target=f, args=(state, failures)) for f in (collect_wom, collect_rp, collect_discord)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    save("state.json", state)
    if not state["wom"].get("members"):
        sys.exit("No member list yet, so there is nothing to publish.")
    build(state, failures)
    print(f"Done. {WOM.count} WOM and {RP.count} RuneProfile requests. Kept old data for: {', '.join(failures) or 'nothing'}")
    if len(failures) > 10:
        sys.exit("Most sections failed.")


if __name__ == "__main__":
    main()
