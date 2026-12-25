"""Run with: python -m unittest discover tests"""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import collect as c

TOTALS = [41, 64, 89, 166, 173, 122]


class Collect(unittest.TestCase):
    def test_combat_tiers_match_runeprofile(self):
        ca = lambda done: c.combat_achievements({"ca": done, "caTotal": TOTALS})
        full, master, none = ca(TOTALS), ca([39, 61, 84, 162, 129, 47]), ca([40, 0, 0, 0, 0, 0])
        self.assertEqual((full["points"], full["tier"]), (2697, 5))
        self.assertEqual((master["points"], master["tier"]), (1988, 4))
        self.assertEqual(none["tier"], -1)

    def test_runeprofile_finds_group_ironmen(self):
        for wom, rp, want in [("regular", "group_ironman", "group"), ("regular", "unranked_group_ironman", "group"), ("regular", "hardcore_group_ironman", "group"),
                              ("regular", "normal", "regular"), ("regular", None, "regular"), ("regular", "ironman", "ironman"),
                              ("ironman", "hardcore_ironman", "ironman"), ("hardcore", None, "hardcore"), ("regular", "hardcore_main", "regular")]:
            self.assertEqual(c.account_type(wom, rp), want, (wom, rp))

    def test_skills_read_all_first_then_oldest(self):
        self.assertEqual(c.skill_queue({}, 8), c.SKILLS)
        read = {s: f"2026-12-20T{i:02d}:00:00Z" for i, s in enumerate(c.SKILLS)}
        w = {"skills": {s: {} for s in c.SKILLS}, "skillsRead": read | {"sailing": "2026-12-19T00:00:00Z"}}
        self.assertEqual(c.skill_queue(w, 3), ["sailing", "attack", "hitpoints"])
        self.assertEqual(len(c.SKILLS), 24)

    def test_dates_from_both_apis(self):
        self.assertEqual(c.iso(c.parse("2026-12-20 16:48:06.70695")), "2026-12-20T16:48:06Z")
        self.assertEqual(c.iso(c.parse("2026-12-20T16:48:06.123Z")), "2026-12-20T16:48:06Z")

    def test_month_range_covers_december_and_leap_february(self):
        self.assertEqual([c.iso(d) for d in c.month_range("2026-12")], ["2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z"])
        self.assertEqual(c.iso(c.month_range("2028-02")[1]), "2028-03-01T00:00:00Z")

    def test_event_points_are_live_and_stay_in_the_month_the_event_was_played(self):
        comps = {"1": {"end": "2027-01-01T07:59:00.000Z", "final": False, "rows": [["Ann", 9], ["Bob", 5]]},
                 "2": {"end": "2026-12-30T00:00:00.000Z"}}   # not started, so no standings
        self.assertEqual(c.event_points(comps, "2026-12"), {"ann": 10, "bob": 7})
        self.assertEqual(c.event_points(comps, "2027-01"), {})

    def test_score_is_capped_at_100_and_counts_event_places(self):
        comps = {"1": {"final": True, "end": "2026-12-08T00:00:00Z", "rows": [["Big Shark", 9], ["Small_Fry", 1]]}}
        box = {m: {"big shark": 9999} for m in c.KC + c.CORE}
        got = c.scores(box, comps, "2026-12")
        self.assertEqual(got["big shark"], [40, 25, 15, 10, 10])
        self.assertEqual(got["small fry"], [0, 0, 0, 0, 7])
        self.assertEqual(c.scores({}, comps, "2026-11"), {})

    def test_bosses_take_turns_and_missing_ones_go_first(self):
        bosses, label = c.CFG["bosses"], c.NOW.strftime("%Y-%m")
        self.assertEqual(c.boss_queue({}, 12), bosses[:24])
        full = {m: {} for m in bosses}
        w = {"now": full, "month": {"label": label, **full}, "read": {m: f"{i:03}" for i, m in enumerate(reversed(bosses))}}
        self.assertEqual(c.boss_queue(w, 12), bosses[::-1][:12])
        del w["month"][bosses[0]]
        self.assertEqual(c.boss_queue(w, 12), [bosses[0]] + bosses[::-1][:11])
        self.assertEqual(c.boss_queue(dict(w, month={"label": "2000-01", **full}), 12), bosses[:24])   # a new month starts again
        self.assertEqual(len(set(c.EVERY)), len(c.EVERY))

    def test_drop_and_log_slot_become_one_line(self):
        row = lambda kind, t, **d: {"type": kind, "createdAt": t, "data": {"itemId": 1, **d}, "enriched": {"itemName": "Dragon harpoon"}, "account": {"username": "A"}}
        state = {"wom": {}, "rp": {"feed": [row("new_item_obtained", "2026-12-20 16:48:11.6"), row("valuable_drop", "2026-12-20 16:48:06.7", value=5)]}}
        feed = c.build_feed(state)
        self.assertEqual(len(feed), 1)
        self.assertEqual((feed[0]["k"], feed[0]["gp"], feed[0]["slot"]), ("drop", 5, True))

    def test_profiles_keep_big_drops_and_new_combat_tiers(self):
        own = [{"type": "new_item_obtained", "createdAt": f"2026-12-{d:02} 10:00:00.1", "data": {"itemId": d}, "enriched": {"itemName": "x"}} for d in range(30, 10, -1)]
        own += [{"type": "valuable_drop", "createdAt": "2026-12-04 20:45:00.1", "data": {"itemId": 20997, "value": 1398649720}, "enriched": {"itemName": "Twisted bow"}},
                {"type": "valuable_drop", "createdAt": "2026-11-04 20:45:00.1", "data": {"itemId": 1, "value": 1398649720}, "enriched": {"itemName": "old"}},
                {"type": "combat_achievement_tier_reached", "createdAt": "2026-11-23 00:18:00.1", "data": {"tierId": 4}}]
        clan = [dict(own[0], account={"username": "A B"})]   # the same activity in both feeds counts once
        rows = c.build_feed({"wom": {}, "rp": {"feed": clan, "accounts": {"a b": {"name": "A B", "feed": own}}}})
        self.assertEqual(len(rows), 23)
        got = c.player_feed(rows, "2026-12")
        self.assertEqual([a["text"] for a in got][-2:], ["Twisted bow", "Elite combat achievements"])
        self.assertEqual(len(got), 14)


if __name__ == "__main__":
    unittest.main()
