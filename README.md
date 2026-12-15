# Salvo Soccer media library

- [Staff library](https://anecdotal-media.github.io/salvo-soccer-upload/imagekit.html) uses ImageKit accounts. Select an album in the sidebar, then drop files into ImageKit or choose **+ New → File Upload**. Staff folder links require ImageKit access.
- [Guest invitations](https://salvo-admin.salvo-soccer-upload.workers.dev/library.html) uses a separate administrator password. Select an event and choose **Copy guest upload link**. The **Manage links** dialog supports creating, closing and renewing invitations. **Albums & uploads** includes controls for nested albums.
- Parents open their event invitation on GitHub Pages without an account. The bare uploader URL does not grant access. Keep invitations private.

## Hosting

GitHub Pages serves the committed `docs/` directory. The administrator and guest APIs run on separate Cloudflare Workers. Files go from the browser to ImageKit using a five-minute signed V2 upload authorization. Guest invitations restrict uploads to a folder. Anyone with an original file's delivery URL can view it. Review media consent and delivery settings before collecting real club photos.

## Maintenance

See the [rollout and demo guide](ROLLOUT.md) for deployment, account setup, limitations and release checks. Run `npm ci`, then `npm test`. Use `npm run build:cloud` before deploying Workers and `npm run build:pages` to regenerate the public files. Run `npm run demo` for a separate in-memory rehearsal on this computer.

Legacy hosting source remains for regression tests and recovery. The published pages use the Cloudflare endpoints. Never commit keys, session credentials, invitation lists or the contents of `.local-salvo/`.

## Library features and invitation records

The administrator dashboard loads the account across folders, newest first. Search uses filenames, tags, descriptions, custom metadata and generated AI labels. Saved searches and favorites are browser-local. Selection supports copying public links or exporting a CSV manifest. Tag and description edits save to ImageKit. Generating labels manually requests the ImageKit AWS auto-tagging extension with a minimum 80% confidence and up to 12 labels. Review extension usage before running it.

The private tagged images in `/salvo-soccer/_system/upload-links` hold invitation metadata. They are hidden from the custom library. Keep these records intact to preserve invitations. Guest links default to 90 days and 200 files per folder. The server chooses the folder from the record and checks the current link version, expiration and folder count before authorizing a transfer.

For recovery, see the [previous hosting notes](https://github.com/anecdotal-media/salvo-soccer-upload/blob/bc82828/README.md).
