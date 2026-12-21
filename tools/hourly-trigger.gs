/**
 * Clan site: hourly trigger.
 *
 * GitHub skips a lot of scheduled runs on quiet repositories, so the site's data can go hours without updating.
 * This Google Apps Script starts the "Update and publish" workflow itself, once an hour, unless a run already
 * started in the last 40 minutes (the GitHub schedule still works when it fires, and a push also starts one).
 *
 * Setting it up:
 *  1. On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
 *     Repository access: Only select repositories → LoanSharks-Clan-Site.
 *     Permissions → Repository permissions → Actions: Read and write. Nothing else is needed.
 *     Pick the longest expiry you're happy with, and note the date: the trigger stops working when it expires.
 *  2. Go to script.google.com → New project, and paste this file in place of the sample code.
 *  3. Project Settings (the gear) → Script properties → Add script property:
 *     GITHUB_TOKEN = the token from step 1. Save.
 *  4. Back in the editor, pick startNow in the function list and click Run. Allow the access it asks for.
 *     The log should say a run was started (or that one already started recently).
 *  5. Pick setUpHourlyTimer and click Run once. From then on it runs every hour by itself.
 *
 * To stop it, run removeHourlyTimer.
 */

const REPO = 'astroferrous/LoanSharks-Clan-Site';
const WORKFLOW = 'update.yml';
const BRANCH = 'main';
const SKIP_IF_RAN_WITHIN_MINUTES = 40;

function setUpHourlyTimer() {
  removeHourlyTimer();
  ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
  Logger.log('The hourly timer is set.');
}

function removeHourlyTimer() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'hourly') ScriptApp.deleteTrigger(t);
  });
}

// Run this by hand to test the token.
function startNow() {
  Logger.log(hourly());
}

function hourly() {
  const token = String(PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN') || '').trim();
  if (!token) throw new Error('Add the GITHUB_TOKEN script property first (Project Settings → Script properties).');

  const last = github(token, 'get', '/actions/workflows/' + WORKFLOW + '/runs?per_page=1');
  if (last.code !== 200) throw new Error('GitHub answered ' + last.code + ' when asked for recent runs: ' + last.text);
  const run = (JSON.parse(last.text).workflow_runs || [])[0];
  if (run) {
    const minutes = (Date.now() - new Date(run.created_at).getTime()) / 60000;
    if (minutes < SKIP_IF_RAN_WITHIN_MINUTES || run.status === 'queued' || run.status === 'in_progress') {
      return 'Skipped: a run started ' + Math.round(minutes) + ' minutes ago (' + run.status + ').';
    }
  }

  const start = github(token, 'post', '/actions/workflows/' + WORKFLOW + '/dispatches', { ref: BRANCH });
  if (start.code !== 204) throw new Error('GitHub answered ' + start.code + ' when asked to start a run: ' + start.text);
  return 'Started a run.';
}

function github(token, method, path, body) {
  const options = {
    method: method,
    muteHttpExceptions: true,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + path, options);
  return { code: res.getResponseCode(), text: res.getContentText() };
}
