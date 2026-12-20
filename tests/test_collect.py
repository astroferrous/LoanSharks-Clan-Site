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

    def test_dates_from_both_apis(self):
        self.assertEqual(c.iso(c.parse("2026-12-20 16:48:06.70695")), "2026-12-20T16:48:06Z")
        self.assertEqual(c.iso(c.parse("2026-12-20T16:48:06.123Z")), "2026-12-20T16:48:06Z")

    def test_month_range_covers_december_and_leap_february(self):
        self.assertEqual([c.iso(d) for d in c.month_range("2026-12")], ["2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z"])
        self.assertEqual(c.iso(c.month_range("2028-02")[1]), "2028-03-01T00:00:00Z")

    def test_score_is_capped_at_100_and_counts_event_places(self):
        comps = {"1": {"final": True, "end": "2026-12-08T00:00:00Z", "rows": [["Big Shark", 9], ["Small_Fry", 1]]}}
        box = {m: {"big shark": 9999} for m in c.KC + c.CORE}
        got = c.scores(box, comps, "2026-12")
        self.assertEqual(got["big shark"], [40, 25, 15, 10, 10])
        self.assertEqual(got["small fry"], [0, 0, 0, 0, 7])
        self.assertEqual(c.scores({}, comps, "2026-11"), {})

    def test_drop_and_log_slot_become_one_line(self):
        row = lambda kind, t, **d: {"type": kind, "createdAt": t, "data": {"itemId": 1, **d}, "enriched": {"itemName": "Dragon harpoon"}, "account": {"username": "A"}}
        state = {"wom": {}, "rp": {"feed": [row("new_item_obtained", "2026-12-20 16:48:11.6"), row("valuable_drop", "2026-12-20 16:48:06.7", value=5)]}}
        feed = c.build_feed(state)
        self.assertEqual(len(feed), 1)
        self.assertEqual((feed[0]["k"], feed[0]["gp"], feed[0]["slot"]), ("drop", 5, True))


if __name__ == "__main__":
    unittest.main()
