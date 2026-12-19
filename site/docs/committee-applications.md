# Committee applications

Run from the project root with Python 3 and the standard library:

```sh
python3 site/server/applications.py
```

The server binds to `127.0.0.1:4174`. Open the public application form at <http://127.0.0.1:4174/apply/> and the password-protected workspace at <http://127.0.0.1:4174/committee/>. A static file server alone cannot save applications or run the workspace.

## Gmail delivery for GitHub Pages

GitHub Pages serves static files and cannot execute `site/server/applications.py`. Publishing the form alone does not publish its application API. The relative `/api/committee/apply` URL therefore fails on the public GitHub Pages host.

The Google Apps Script relay in `site/integrations/google-apps-script/Code.gs.template` provides an email delivery route without putting Gmail credentials in the website. It sends each valid application to the private, server-configured committee inbox and uses the applicant email as Reply-To. It never accepts a recipient from the browser. The browser posts via a hidden form and waits for a Google receipt with a matching nonce and request key; an opaque cross-origin response is never treated as success. Retries with the same unchanged answers reuse their application reference.

Generate the private setup files in the local singular `Document` folder:

```sh
python3 site/tools/prepare_gmail_relay.py
```

This reads only the notification recipient from the existing private settings and copies the current role catalogue into the relay. The generated `Code.gs` and activation guide are outside the public repository. In Google Apps Script, create a private project, paste `Code.gs`, run `configure()` and grant the Google send-mail permission. Deploy the web app as its owner with access for anyone, including signed-out applicants. This Google authorization and deployment are required before delivery can work.

After obtaining the public URL ending in `/exec`, check its health response (`configured: true` and the current `roleCount`), then configure the browser:

```sh
python3 site/tools/prepare_gmail_relay.py --deployment-url https://script.google.com/macros/s/DEPLOYMENT_ID/exec
```

The URL in this command is an example, not a deployed service. Never publish an invented deployment ID. The actual endpoint belongs in `site/data/committee-delivery.json`. Before activation, use the local Python API configuration. The published form selects `google-apps-script` and its confirmed `/exec` URL through that configuration file. Redeploy the Google web app after regenerating a changed role catalogue, and update the browser URL if Google assigns a new deployment.

The Gmail route retains applications in the committee mailbox, not the local Python database; the existing committee workspace does not automatically receive those email-only applications. Google mail quotas apply. Success is returned only after Google's mail API accepts the message; inbox arrival and spam classification require a real delivery check. No real mail is sent by the automated checks.

```sh
node --test site/tools/check_gmail_delivery.mjs
python3 site/tools/check_applications.py
```

## Private storage and sign-in

The default private directory is `~/Document/HikingClubData`, outside the website root and using `Document` in the singular. On first launch, the server generates `admin-password.txt` there; use that password to sign in. The startup output identifies the path without printing the password. `HC_ADMIN_PASSWORD` can supply a password of at least 12 characters instead.

Applications, review statuses, committee notes, interviews and the notification queue persist in `applications.sqlite3`; SMTP configuration persists in `settings.json`. Restarting the server preserves these records and ends existing sign-in sessions. Keep this directory private and outside the repository; do not commit its files. `--data-dir` changes its location, and the server rejects storage inside the website root.

## Applications and notifications

The form collects personal details, programme/year, experience, interests, one or more roles and contact consent. The role definitions come from `site/data/committee-roles.json`, shared by the public form and private committee workspace. They include Logistics & Equipment, Alpine, Entertainment and Trail Running coordinators. Keep existing role IDs stable so saved applications and interview bookings remain valid. A successful submission saves the application and queues a committee notification together; email setup or delivery failure does not prevent persistence.

In **Email settings**, set the committee notification inbox, website URL, SMTP host, port, encryption, sender, username and password. STARTTLS and SSL/TLS are supported. Leave the password blank to retain it; changing the SMTP host or username can require re-entering it. The website URL supplies the private review link in notification messages.

Notifications wait until SMTP is configured, then the server worker attempts delivery automatically. Use **Refresh** to inspect queued, sent and failed counts, **Send a test email** to test delivery, and **Retry failed notifications** after correcting a delivery problem. These actions send email only when explicitly used or when a configured queue is processed. Changing the inbox affects new applications; already-addressed notifications retain their original recipient. `--notify-email committee@example.com` can seed the inbox on first launch; later changes belong in the workspace.

## Review and interviews

Use search, role, status and programme filters to find applications. Open a candidate to save a review status and private notes, or book an interview for a role that candidate selected.

For a batch, mark candidates **Shortlisted**, open **Interview agenda**, then choose a time window, interview length, break, role, interviewer/panel and location. **Preview agenda** prepares one slot per eligible shortlisted candidate without an existing interview. Review the preview and any candidates left without a slot, then select **Confirm interview schedule** to save it. Editing planner inputs clears the preview. Times use `Europe/Stockholm`.

Saving checks overlapping interviews for the same candidate or the same interviewer/panel name, including conflicts introduced after a preview. Use a consistent panel name: the server compares that name, not individual panel members. Failed batch conflict checks save no partial batch. Interviews can be cancelled from the agenda.

**Export calendar** downloads the authenticated, private ICS calendar. It contains candidate information; share it only with intended committee members. Booking, cancellation and export do not send candidate invitations. Arrange candidate communication separately.

## Development and verification

Relevant sources are `apply/index.html`, `committee/index.html`, `site/assets/css/committee.css`, `site/assets/js/committee-apply.js`, `site/assets/js/committee-admin.js` and `site/server/applications.py`. Recruitment pages reuse the existing official logos, paper/navy/pine palette, Newsreader headings and Schibsted Grotesk interface text. Their added layout uses labelled native fields, fieldsets, ruled rows and the planner preview/confirmation flow.

Run the integration checks from the project root:

```sh
python3 site/tools/check_applications.py
```

Checks use temporary data and simulated mail delivery; they do not send real emails. Browser visual verification remains outstanding, so this documentation makes no rendered-layout or computed-style claims.

The Python application and private recruitment workspace require server hosting, private persistent storage and HTTPS. The public GitHub Pages website can instead use the activated Gmail relay for email-only delivery. Uploading static pages alone never activates either receiving service.
