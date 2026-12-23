# LoanSharks

The home page for the LoanSharks Old School RuneScape clan. It joins the clan's Wise Old Man and RuneProfile data and refreshes every hour.

| Page | What it shows |
|---|---|
| **Home** | This month's totals, the latest drops, log slots and milestones, Discord and the last competition |
| **Leaderboards** | EHB, EHP, collection log and KC by month, year or all time, filtered by account type, with best days, weeks and months |
| **PvM** | Clan KC by month and year for Raids, Waves (Colosseum, Inferno, Fight Caves), Bosses, Skilling Bosses and Clue Scrolls |
| **Combat Achievements** | How many members hold each tier, and everyone ranked by points |
| **Shark Score** | A monthly score out of 100, its rules and past winners |
| **Members** | Everyone in the Wise Old Man group, each with their own profile, and a New Fish tab for anyone who joined in the last 30 days |
| **Compare** | Two members side by side: overview, skills and kill counts for the month, year or all time. Each comparison has its own link |
| **Events** | Every Wise Old Man competition and its results, split into BOTW, SOTW and Special by its title, and links to event sites |

## Publish it

1. Create a public GitHub repository and push this folder to its `main` branch.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. In **Actions → Update and publish**, choose **Run workflow**. After that it runs by itself every hour.

The first few runs take about 15 minutes each because they also read past months and every RuneProfile account, a share at a time. Finished months are kept, so later runs take about 6 minutes. Regular bosses take turns, 12 per run, so each is read about every 5 hours.

### Optional secrets

Add these in **Settings → Secrets and variables → Actions**.

- `WOM_GROUP_CODE`: the Wise Old Man group verification code. The site then asks Wise Old Man once a day to refresh the members, which keeps the totals accurate. Anyone with this code can edit the group, so only store it as a secret.
- `WOM_API_KEY`: a Wise Old Man API key. The site works without one.

## How the hourly update works

`tools/collect.py` needs only Python. It makes one request at a time to each site, about 18 a minute to Wise Old Man and 26 to RuneProfile, both under their limits. Visitors never call either API. If a request fails, that section keeps its last good data. Each visitor's browser also keeps the last stats it loaded and shows those if a later load fails.

The workflow keeps the data on a `data` branch with a single commit that it replaces each hour. Don't delete that branch: it holds the finished months.

- Try it locally: `python tools/collect.py`, then open `index.html`.
- Rebuild the page data without any requests: `python tools/collect.py build`
- Run the tests: `python -m unittest discover tests`

## Change things

- `config.json`: Shark Score points and caps, which bosses belong to Raids, Waves, Bosses, Skilling Bosses and Clue Scrolls, the group, competitions from outside the group to include (`extraCompetitions`, by Wise Old Man ID) and the Discord invite.
- `js/config.js`: event site links.

Combat achievements, quests and diaries only exist for members who sync with the RuneProfile plugin. Others are left off those boards instead of shown as zero.

## Assets

Fonts are the RuneLite client fonts. Skill, boss, rank and item images are from Old School RuneScape, by way of Wise Old Man, the OSRS Wiki and RuneLite. Old School RuneScape belongs to Jagex. This is an unofficial fan site.
