# New Year's Eve photo booth

A photo booth web page for iPhone Safari, for the party on December 31, 2026.

Tap Start, wait for the 5 second countdown, pick a background and filter, then Retake or Save. Photos are stored on the phone first and then sent to the host's Google Drive folder. Backgrounds are replaced on the phone itself. No photo goes anywhere except to the host's own script.

Plain HTML, CSS and JavaScript, with no build step. After the first load it works without internet.

## Set up Google Drive

1. In Google Drive, open your photo folder. In the address bar, copy the part after `/folders/` (stop before any `?`). That is the folder ID.
2. Go to script.google.com and choose **New project**. Delete what is there and paste in all of [`apps-script/Code.gs`](apps-script/Code.gs). Save.
3. Open **Project Settings** (the gear), scroll to **Script Properties** and add two properties:
   - `FOLDER_ID`: the folder ID
   - `PASSCODE`: a new passcode of at least 8 characters, not used anywhere else
4. Back in the editor, choose `checkSetup` in the function menu and tap **Run**. Google asks for permission. As this is your own script, you may need **Advanced**, then **Go to (project name)**. The log should say "Ready" with your folder's name.
5. Choose **Deploy**, **New deployment**, gear icon, **Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Choose **Deploy** and copy the Web app URL, which ends in `/exec`.
6. On the iPhone, open the booth, press and hold the **2027** badge for 2 seconds, paste the URL, type the passcode, then tap **Test upload**.

Never put the folder ID, folder link, script URL or passcode in this repository.

**After editing the script:** choose **Deploy**, **Manage deployments**, the pencil, then under **Version** choose **New version**, then **Deploy**. The URL stays the same. (A "New deployment" would give you a different URL.) Changes to Script Properties work at once, with no new deployment.

**If the script is locked** after repeated wrong passcodes, wait 10 minutes, or run `unlock` from the editor.

## Add your own backgrounds

Hold the **2027** badge, enter the passcode and scroll to **Backgrounds**. Tap **Add pictures or GIFs** and choose as many as you like, up to 40 in all. Every guest then sees them first in the background row, as Party 1, Party 2 and so on. **Remove** takes one away. They stay on that phone and are never uploaded.

Backgrounds with a small play mark move on the screen: four are built in, and GIFs move too. The saved photo is a still picture of the moment when Save was tapped. If a GIF from the Photos app does not move, save it to the Files app and choose it from there.

Guests can also use a picture or GIF for one photo with **Add my own**.

## 10 minute test on the iPhone

Use a normal Safari tab, not Private Browsing, because private tabs erase saved photos. Use the same browser and tab type at the party: Safari, Chrome and a Home Screen icon each keep their own separate settings and photos.

1. Open the booth and allow the camera. To stop it asking again, open the page menu in the address bar, then **Website Settings**, and set Camera to **Allow**.
2. Hold the **2027** badge for 2 seconds. Enter the script URL and passcode and tap **Test upload**. Wait until **Works offline** says "Ready" and **Background changer** says "Ready (GPU)" or "Ready (CPU)".
3. Take a photo. Check for five beeps, big numbers next to an arrow that points at the front camera, and a white flash.
4. Hold up some writing. It should look reversed in the preview and normal in the saved photo.
5. With two or more people, arms raised, try three backgrounds, including a moving one, each filter and the frame. Tap **Save** and wait for "Saved to Drive".
6. Open the folder in Drive. There should be two files for that photo: finished and original.
7. Tap **Retake** once. Then take another photo and leave the phone alone for 60 seconds. It should save itself and return to Start.
8. Turn on Airplane Mode, with Wi-Fi off. Reload the page, then take and save a photo. It should say "Saved on this phone, will upload".
9. Turn the connection back on. Within about 30 seconds the status should change to "Saved to Drive".
10. Turn the phone sideways, once each way, and take a photo. The arrow should point at the front camera both times. Try the back camera. Lock and unlock the phone, and check that the preview comes back.

## Party checklist

- [ ] Test upload on the party Wi-Fi, from the exact spot where the phone will stand
- [ ] Lamp facing the guests, not behind them
- [ ] Mark on the floor where groups should stand
- [ ] Phone steady, camera at about eye height
- [ ] Screen brightness at full
- [ ] Charger connected
- [ ] Auto-Lock off: Settings, Display & Brightness, Auto-Lock, Never
- [ ] Guided Access on: Settings, Accessibility, Guided Access. Also set its own Display Auto-Lock to Never. Start it with a triple click of the side button
- [ ] Silent mode off, volume up
- [ ] At least 5 GB of free storage
- [ ] Do Not Disturb on, so that messages do not show
- [ ] Host passcode known to one other person
- [ ] Regular Camera app as the backup
- [ ] Afterwards: open the host screen and check that 0 photos are waiting before closing the tab or clearing Safari data

## For developers

    pip install -r tests/requirements.txt && playwright install webkit
    pytest tests          # or run each file on its own at the same time, which is quicker

The tests use a pretend camera and run the real `Code.gs` against a pretend Drive. After changing any app file, run `python3 tools/make_sw.py`, so that phones pick up the new version.

| Part | Version | Licence |
| --- | --- | --- |
| @mediapipe/tasks-vision | 1.5.0 | Apache-2.0 |
| Selfie multiclass segmentation model (256 x 256, float32, v1) | sha256 `c6748b12…07e0e0` | Apache-2.0 |
| qrcode-generator, by Kazuhiko Arase | 2.0.4 | MIT |

MediaPipe normally sends usage metrics (not photos) to Google. `js/no-metrics.js` answers that request on the phone, so they are not sent.
