# Publishing the Chrome extension

How to put the Butterknife extension in the Chrome Web Store, and how to update it later. How the extension works: [adr/0004](adr/0004-companion-extension.md).

## 1. Before you upload

- [x] **Contact email** is set: `CONTACT_EMAIL` in `shared/legal.ts`.
- [ ] **Deploy the site.** The privacy page and the Gradescope switch-off must be live before Google reviews the extension. Check https://butterknife.vercel.app/en/privacy.
- [ ] **Gradescope stays off.** `GRADESCOPE_ENABLED` in `shared/gradescope-switch.ts` is `false`, so the extension doesn't ask for access to gradescope.com. See section 8 before turning it on.
- [ ] **Try the extension once in Chrome** (section 2).
- [x] **Screenshots** are ready, in `extension/store-assets` (made with demo data).

## 2. Build the package

In PowerShell, from the project folder (`npm.cmd`, because Windows may block plain `npm` with "running scripts is disabled"):

```powershell
$env:WXT_BUTTERKNIFE_ORIGINS = "https://cheesefork-plus-plus.vercel.app,https://butterknife.vercel.app"
npm.cmd run ext:test
npm.cmd run ext:zip:store
```

The file to upload is `extension/.output/butterknife-extension-<version>-chrome-store.zip`.

The extension only talks to the address in `WXT_BUTTERKNIFE_ORIGINS`. If the site moves to another domain, build and upload a new version. For more than one address, separate them with commas; the toolbar icon opens the first. Until every student has moved, keep the site's former address (`cheesefork-plus-plus.vercel.app`) first. Afterwards, build with only the new one.

To try the store build before uploading:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `extension/.output/chrome-mv3-store`.
3. Check the name (ButterKnife, with a capital K) and the butter icon. The icon is in color, and clicking it opens Butterknife.

The live site won't detect this copy: without the store, Chrome gives it a random ID. To test connecting, run `npm.cmd run ext:build:dev`, load `extension/.output/chrome-mv3-dev` instead, and use the local site on http://localhost:3000.

## 3. Create the developer account (once)

1. Choose the Google account that will own the extension. The developer email can't be changed later, so a separate account just for publishing is a good idea.
2. Turn on 2-Step Verification for it. Google requires it for publishing and updating.
3. Open the [developer dashboard](https://chrome.google.com/webstore/devconsole), accept the agreement and pay the one-time registration fee.
4. Fill in the **Account** page: publisher name and contact email. Complete anything else the dashboard asks for there.

## 4. Upload and fill in the listing

In the dashboard, click **Add new item**, choose the zip and click **Upload**. Then go through the tabs.

### Store Listing

| Field | Value |
| --- | --- |
| Name and short description | Taken from the package |
| Category | Education |
| Language | Hebrew (or English, matching the description you paste) |
| Store icon | `extension/public/icon/128.png` |
| Screenshots | `extension/store-assets/he` or `/en`, 5 each, 1280×800. Upload them in number order. The store takes 1 to 5 |
| Small promo tile | `extension/store-assets/promo-440x280.png`. Optional, but listings without one rank lower |
| Homepage URL | https://butterknife.vercel.app |

**Description, Hebrew:**

```text
התוסף של ButterKnife מחבר את אתרי הקורסים שלך בטכניון ליומן אחד, בלי להעתיק קישורים ידנית.

מה הוא מחבר:
• CheeseFork: המערכת והמבחנים
• Moodle: מטלות, תאריכי הגשה ומה כבר הוגש. אחרי החיבור אפשר גם להגיש עבודות מתוך ButterKnife
• WeBWorK: תרגילים, תאריכים והתקדמות
• grades.cs: תרגילי בית במדעי המחשב

איך זה עובד:
1. נכנסים ל-ButterKnife ובוחרים מה לחבר.
2. התוסף פותח את האתר, ואם צריך, מתחברים בו כרגיל.
3. הלשונית נסגרת לבד והמטלות מופיעות ביומן.

פרטיות:
• התוסף ניגש לאתר רק כשמחברים, פותחים או מרעננים את ButterKnife.
• הוא לא קורא סיסמאות, לא מעתיק עוגיות ולא אוסף היסטוריית גלישה.
• הוא לא שומר עותק קבוע במחשב.

צריך חשבון ב-ButterKnife. זהו פרויקט סטודנטים עצמאי, שאינו שירות של הטכניון.
```

**Description, English:**

```text
The ButterKnife extension brings your Technion course sites into one calendar, with no links to copy by hand.

What it connects:
• CheeseFork: your schedule and exams
• Moodle: assignments, due dates and what you've submitted. Once connected, you can also submit homework from ButterKnife
• WeBWorK: homework sets, dates and your progress
• grades.cs: Computer Science homework

How it works:
1. Open ButterKnife and pick what to connect.
2. The extension opens the site. Sign in there as usual if you need to.
3. The tab closes by itself and your assignments appear in the calendar.

Privacy:
• It opens a site only when you connect, open or refresh ButterKnife.
• It doesn't read passwords, copy cookies or collect your browsing history.
• It keeps no permanent copy on your computer.

You need a ButterKnife account. This is an independent student project, not a Technion service.
```

### Privacy

**Single purpose:**

```text
Connects a Technion student's own course sites (CheeseFork, Moodle, WeBWorK and grades.cs) to their ButterKnife calendar.
```

**Permission justifications:**

| Permission | Text to paste |
| --- | --- |
| `webRequest` | Moodle answers its mobile sign-in with a moodlemobile:// link in a redirect header, which a normal page can't read. The extension reads that header only for Moodle's sign-in address, and uses it only in the tab it opened after the student clicked Connect. It never blocks or changes a request. The key inside the link goes only to the student's ButterKnife account, which uses it to read their assignments and to submit homework when they ask. |
| `storage` | Holds the state of a running connection and its result in session storage (memory only) until the ButterKnife page collects it once. Also clears settings left by older versions. |
| Host permission `https://*.technion.ac.il/*` | Moodle and WeBWorK run on several Technion subdomains that change by year. The extension opens the student's own course pages there, with their existing sign-in, to read homework names, dates and progress. |
| Content scripts on `cheesefork.cf` and `grades.cs.technion.ac.il` (if asked) | Find the student's own calendar link on the page. On CheeseFork the script acts only in a tab the extension opened for connecting. |

**Remote code:** No. All the code is in the package.

**Data usage.** Tick:

- **Personally identifiable information:** the grades.cs calendar link contains the student's ID number.
- **Authentication information:** the Moodle link contains an access key, and calendar links are private. The website uses the key to read the student's assignments, and to submit homework when the student asks. The extension itself never submits anything.
- **Website content:** homework names, dates and progress.

Leave the others empty, unless the wording on the form clearly covers something the extension does. Then confirm the three statements: the data isn't sold, isn't used for unrelated purposes, and isn't used for credit checks. These answers must match the privacy page.

**Privacy policy URL:** `https://butterknife.vercel.app/en/privacy`

### Distribution

- **Payment:** free.
- **Visibility:** Public. Choose Unlisted to share it by link only first, for example with a few test students.
- **Countries:** all, or only Israel.

### Test instructions

Reviewers can't sign in to the Technion's sites, so explain that. The box takes up to 500 characters. Put the email and password from `private/reviewer-account.txt` (not in git) in their own fields, and add the video link:

```text
Works with our web app; it has no popup, the toolbar icon opens the app.
1. Sign in at https://butterknife.vercel.app/en/login with the email and password provided.
2. Name (top left) > Settings > Plugins: the extension shows as installed.
3. CheeseFork > Connect > "Get it for me": cheesefork.cf opens in a new tab. Close it; a "tab was closed" message is expected.
Moodle, WeBWorK and grades.cs need a Technion student login we can't share. Full flow: [video link]
```

About the reviewer account:

- It exists on the live site with 5 demo tasks and 4 planned work blocks. They are private to it: no student sees them.
- It follows no courses and has no connected sites, so no shared course data reaches it. Don't add courses to it: a real course brings in that course's real assignments.
- What a reviewer writes in Feedback (a request, a vote or a comment) is public. Check that page after the review.
- `supabase/scripts/cleanup-dev-data.sql` keeps it, although it ends in `@dev.cfpp.local`. Keep it after the first review too: every update is reviewed again.
- Never give reviewers a real student account or a Technion password.

The site recognises the store version only after section 6, so "shown as installed" won't work during the first review unless the ID is set early. The dashboard shows the item's ID right after the upload: set `NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_ID` and redeploy **before you submit**.

## 5. Submit

1. Click **Submit for Review**. If a tab is incomplete, the dashboard says what is missing.
2. In the dialog, choose whether it is published automatically after approval. If you publish by hand, do it within 30 days of approval, or it goes back to a draft.
3. Wait for the email. Google gives no fixed review time.

If it is rejected, the email names the policy. Fix it, raise the version if the package changed, upload and submit again.

## 6. Connect the site to the store version

In Vercel → the project → **Settings → Environment Variables**, for Production:

| Variable | Value | When |
| --- | --- | --- |
| `NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_ID` | The 32-letter ID from the dashboard | After the upload, before submitting |
| `NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_STORE_URL` | The address of the store page | Once it is published |

**Redeploy after each change.** These values are built into the site, so saving them isn't enough.

Then check on the live site:

- [ ] "Get the extension" opens the store page.
- [ ] After installing, Settings → Plugins shows the extension as installed.
- [ ] Connecting Moodle and CheeseFork works.

## 7. Publish an update

1. Raise `version` in `extension/package.json`. The store refuses a version it already has.
2. Build the zip (section 2).
3. In the dashboard, open the item → **Package → Upload new package**.
4. Update the listing and the Privacy tab if something changed, then submit.

Chrome updates students' copies by itself. If an update adds a permission, Chrome may turn the extension off until the student accepts it.

### Moving to a new domain

The extension only answers the addresses it was built with, so update it **before** moving the site:

1. Raise the version and build with both addresses:

   ```powershell
   $env:WXT_BUTTERKNIFE_ORIGINS = "https://butterknife.vercel.app,https://<new domain>"
   npm.cmd run ext:zip:store
   ```

2. Publish the update and give Chrome a few days to update students' copies. Both addresses work with this version.
3. Move the site: add the domain in Vercel, set `NEXT_PUBLIC_APP_URL` and redeploy. Update the Site URL and redirect addresses in Supabase, and in Google sign-in if they are listed there.
4. In the store listing, change the homepage, the privacy policy URL and the test instructions.
5. Once nobody uses the old address, publish a version with only the new one.

The extension's ID and store page stay the same, so the two Vercel values from section 6 don't change.

## 8. Turning Gradescope on later

Gradescope's terms ban tools like ours, so get permission first (adr/0004). Then:

1. Set `GRADESCOPE_ENABLED` to `true` in `shared/gradescope-switch.ts`.
2. Set today's date in `LEGAL_UPDATED` in `shared/legal.ts`. The legal pages bring back the Gradescope text by themselves.
3. Put Gradescope back in the store description, the single purpose and the permission justifications.
4. Deploy the site and publish an extension update (section 7).

## Official pages

- [Register](https://developer.chrome.com/docs/webstore/register)
- [Publish](https://developer.chrome.com/docs/webstore/publish)
- [Images](https://developer.chrome.com/docs/webstore/images)
- [Privacy tab](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
