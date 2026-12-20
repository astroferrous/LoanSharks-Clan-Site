# LoanSharks

The home page for the LoanSharks Old School RuneScape clan. It joins the clan's Wise Old Man and RuneProfile data and refreshes every hour.

| Page | What it shows |
|---|---|
| **Home** | This month's totals, the latest drops, log slots and milestones, Discord and the last competition |
| **Leaderboards** | EHB, EHP, collection log, raids and waves by month, year or all time, filtered by account type, with best days, weeks and months |
| **Raids & Waves** | Clan totals by month and year for the four raids, the Colosseum, the Inferno and the Fight Caves |
| **Combat Achievements** | How many members hold each tier, and everyone ranked by points |
| **Shark Score** | A monthly score out of 100, its rules and past winners |
| **Members** | Everyone in the Wise Old Man group, each with their own profile, and a New Fish tab for anyone who joined in the last 30 days |
| **Events** | Every Wise Old Man competition and its results, split into BOTW, SOTW and Special by its title, and links to event sites |

## Publish it

1. Create a public GitHub repository and push this folder to its `main` branch.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. In **Actions → Update and publish**, choose **Run workflow**. After that it runs by itself every hour.

The first run takes about 15 minutes because it reads every past month of the year and every RuneProfile account. Finished months are kept, so later runs take about 5 minutes.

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

- `config.json`: Shark Score points and caps, which raids and waves count, the group and the Discord invite.
- `js/config.js`: event site links.

Combat achievements, quests and diaries only exist for members who sync with the RuneProfile plugin. Others are left off those boards instead of shown as zero.

## Assets

Fonts are the RuneLite client fonts. Skill, boss, rank and item images are from Old School RuneScape, by way of Wise Old Man, the OSRS Wiki and RuneLite. Old School RuneScape belongs to Jagex. This is an unofficial fan site.
