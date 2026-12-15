# Salvo Soccer media library

## Client walkthrough

1. Sign in to the [Salvo staff dashboard](https://salvo-admin.salvo-soccer-upload.workers.dev/library.html). Select **Branding → Logos → Wide** in the sidebar. Drop files or choose **Upload files**. Share a staff folder link with a teammate who has a Salvo login.
2. As administrator, open **Spring Cup**. Use **Open upload page** to preview the parent experience or **Copy guest upload link** to share privately. For a general invitation, choose **General uploads** and ask contributors to enter a common event name.
3. Use a small, approved image. Open the guest link in a private window and confirm the event name. Choose a file and press **Upload**. Wait for the thank-you message. The guest gets no library access.
4. Return to the administrator view and choose **Refresh**. Confirm the file appears in Spring Cup. Use **Manage links** to create an invitation with an expiry date and a file limit. **Close link** prevents further authorizations. **Renew for 90 days** issues a replacement link and invalidates the previous one.
5. In **Staff access**, choose **Create login** and enter a teammate’s email. Share the generated password securely when it appears. No email is sent. Removing a login revokes its sessions. These accounts can access shared media across Salvo folders. Guest invitation controls and private submission details require administrator access. **ImageKit tools** opens the separate native interface for ImageKit users.

For a private rehearsal with no vendor writes, run `npm run demo` and open [the demo on this Mac](http://127.0.0.1:4337/). Use **Spring Cup → Open upload page**. A second terminal can run `npm run demo:check` to submit a crest and compare the saved bytes. This separate, loopback-only library holds files in memory. It needs no credentials and resets when stopped. Its links only work on that computer. Use sample media. The Uppy interface loads from its CDN.

## Release checklist

- Before using real player media, obtain club approval for consent, retention, account ownership and link sharing. Guests can forward invitations. Original media URLs are accessible to anyone holding the URL. Use a private delivery setup before collecting any assets that require restricted viewing.
- Confirm ownership, guest recipients and staff access. The administrator can see the connected ImageKit account. Keep unrelated assets outside the shared Salvo folders. Use individual Salvo logins and keep the administrator password private. Preserve the StaffDirectory binding and migration history when deploying.
- Test a small photo, an actual phone video and a denied file on the devices the club uses. The page accepts up to 20 files per batch, 25 MB per image and 100 MB per video. The provider plan may impose additional limits. Check storage and transfer usage during an event.
- Test a closed invitation and a new invitation in a signed-out window. The per-folder limit counts stored files when a transfer is authorized. Parallel transfers can exceed that count. A transfer signed before closure may complete within five minutes. Rate limiting is per Cloudflare location and IP, so monitor shared venue networks.
- Sign out after presenting. Signing out clears the cookie on that browser. Rotate the session secret to invalidate all sessions. Administrator access lasts eight hours. Passwords are generated randomly, with no human-chosen passwords or self-service reset.

## Operations

The two Worker entry points are `cloud/password.mjs` and `cloud/guest.mjs`. They share the folder and media functions compiled by `scripts/cloud-build.mjs`. Production uses no Cloudflare Access subscription. Use Node 22 or later, `npm ci`, and the account's Wrangler sign-in.

- Both Workers use encrypted bindings named `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_PUBLIC_KEY` and `PARENT_GATEWAY_SECRET`. Keep the signing secret stable across deployments. The administrator also uses `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` and `SESSION_SECRET`. The guest service can accept `LEGACY_INVITE_HASHES`, a comma-separated list of SHA-256 fingerprints of exact previously issued invitations. Revocation, version and expiry are checked in ImageKit on every authorization.
- Initial provisioning only requires private local files under the ignored `.local-salvo` directory. Use mode 0700 for that directory and 0600 for its files. Save the administrator email as `admin-email`, matching ImageKit public key as `public`, and a cryptographically random 32-byte hex signing secret as `signing`. The setup command `LEGACY_LINKS=/path/to/private-links.json node scripts/configure-cloud.mjs` writes these to Cloudflare and computes the fingerprints. Omit the variable if there are no saved invitations.
- Run `node scripts/setup-cloud.mjs` once on a trusted Mac to provision the private key and generate a password. Open the printed local address, check the key pair and save the generated password. Running it again rotates the password and session secret. The local server exits after success. Its address and credential form are never included in the published site.
- Run `npm test` before deployment. Run `npm run build:cloud` before using `npx wrangler deploy -c wrangler.admin.jsonc` and `npx wrangler deploy -c wrangler.guest.jsonc`. The guest service accepts only the Pages origin. Keep the Workers subdomain consistent with the published URLs.
- Verify guest access with `LEGACY_LINKS=/path/to/private-links.json node scripts/check-live.mjs`. It checks authorization only and transfers no media. Inspect the sign-in page in a signed-out browser. Only after verification, run `npm run publish:pages`, review the generated docs directory and publish it through the repository's existing GitHub Pages branch.
- If a release fails, keep the last working Pages files, or restore their prior Git revision and redeploy the prior Worker versions. Verify both endpoints before sharing invitations. Keep secrets outside Git and do not log event URLs. Retire old authorization services only after the migration and link checks.

## Parent submissions
General uploads uses the dedicated folder /salvo-soccer/general-uploads. In Manage links, create its invitation once and renew or close it as needed. The guest must supply an event name. Other links take the event from the invitation. An organizer can supply an optional game date on a new event, which parents can adjust. The date is the game date, distinct from the upload date.

The guest Worker checks up to 20 files in one authorization request. Event, date, team, opponent and location are ordinary searchable ImageKit tags. Keep personal information out of those fields and original filenames. The batch and item tags connect assets to the submission, so preserve them when editing in ImageKit. As administrator, open a file in the dashboard and expand Submission details to read private information. Contact details are self-reported. Staff should confirm publication rights before use.

The Salvo admin Worker owns the Submission Durable Object binding. Deploy admin before guest. A storage alarm removes each record after 90 days from authorization, including records for abandoned transfers. The club should agree on retention before rollout. Removing a media file does not remove the submission immediately. Expiry does not remove media or tags. The public page contains no invitation secrets.

## Shared favorites

1. In the [Salvo dashboard](https://salvo-admin.salvo-soccer-upload.workers.dev/library.html), select the star on a Salvo photo or video in the grid or preview. The file stays in its original folder.
2. Open [Shared favorites](https://salvo-admin.salvo-soccer-upload.workers.dev/library.html#favorites) to see the team’s selects. The star updates the shared salvo-favorite tag. Click it again to remove a favorite for everyone.
3. The first star on a Salvo image requests ImageKit's **Salvo favorites** saved extension. Staff edits are checked every five minutes, up to five new or pending files per check. Open the file's Tags to review results. Videos skip AI. Removing the star preserves tags, and starring again does not resubmit a task. Older browser-only selections remain private.
4. Automatic requests are limited to 150 per UTC calendar month. This counts requests, not total account usage. Other ImageKit tools share the same extension allowance. Files over the limit stay favorited and can be processed in a later month. A failed or uncertain submission is not automatically resubmitted. Check ImageKit before running any manual task.
5. The administrator Worker owns the FavoriteManager binding, saved extension ID, request counts and per-file processing records. Keep this binding and migration history when redeploying. The public parent service has no favorite or AI endpoint. Review the scene list in cloud/favorites.mjs and edit the existing saved extension in ImageKit to keep both aligned when changing tags.
