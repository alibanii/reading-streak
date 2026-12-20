# Reading Streak

A small web app that helps you read every day. It works offline and installs to your phone's home screen. There is no app store, no account and no server: everything is saved on your phone.

## What it does

- **5-minute timer.** Tap *Start reading*. Once you reach the daily minimum, the day counts. The timer keeps running if you lock the phone or close the app.
- **Time tracking.** Every session is recorded: today, this week, this month, all time, average per reading day, minutes-per-day chart and a calendar.
- **A small minimum.** By default a day counts with **5 minutes or 1 page**. You can change this under *More*.
- **Streak freezes.** You earn one on every 7th day of a streak (you can keep 2). A single missed day uses one automatically. Two missed days in a row always end the streak ("never miss twice").
- **Books.** Track the page you're on, the time spent per book, and the books you've finished. You can also set a book aside without guilt.
- **Reading moment.** Choose a fixed time and place ("after dinner, on the sofa"). It shows on the Today screen.
- **Backup.** Save your data to a file and restore it on a new phone.

## Put it on your phone

1. Publish the site (see below) and open its address once **with internet**.
2. **iPhone:** in Safari, tap Share, then *Add to Home Screen*.
   **Android:** in Chrome, tap ⋮, then *Install app* or *Add to Home screen*.
3. From then on it opens from the home screen and works without internet.

## Publish with GitHub Pages (free)

Free GitHub Pages needs a public repository.

1. *Settings → General → Danger Zone → Change visibility → Public*.
2. *Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save*.
3. After a minute the app is live at `https://<your-username>.github.io/reading-streak/`.

Your reading data is never uploaded. Only the app's code is public.

## Making changes

- Plain HTML, CSS and JavaScript (ES modules), with no build step.
- `js/logic.js` holds the date, streak and freeze rules, and has no DOM code. `js/app.js` holds the screens.
- **After changing any file, bump `VERSION` in `sw.js`.** Otherwise phones keep the old offline copy.
- Run the logic tests with `npm test` (Node 20+, no dependencies).
- To try it locally, run `python3 -m http.server` in this folder and open http://localhost:8000.
