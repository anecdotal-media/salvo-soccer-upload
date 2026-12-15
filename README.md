# Salvo Soccer media library

- Open the [Salvo staff dashboard](https://salvo-admin.salvo-soccer-upload.workers.dev/library.html) with your individual Salvo login. Select a folder, then drop files or choose **Upload files**. Use **Copy staff folder link** for teammates. The optional **ImageKit tools** view uses separate ImageKit accounts.
- Administrators use **Staff access → Create login** for each teammate and **Manage links** for guest invitations. To invite a contributor to a specific album, open the album and choose **Copy guest upload link**.
- Parents open their event invitation on GitHub Pages without an account. The bare uploader URL does not grant access. Keep invitations private.

## Hosting

GitHub Pages serves the committed `docs/` directory. The administrator and guest APIs run on separate Cloudflare Workers. Files go from the browser to ImageKit using a five-minute signed V2 upload authorization. Guest invitations restrict uploads to a folder. Anyone with an original file's delivery URL can view it. Review media consent and delivery settings before collecting real club photos.

## Maintenance

See the [rollout and demo guide](ROLLOUT.md) for deployment, account setup, limitations and release checks. Run `npm ci`, then `npm test`. Use `npm run build:cloud` before deploying Workers and `npm run build:pages` to regenerate the public files. Run `npm run demo` for a separate in-memory rehearsal on this computer.

Legacy hosting source remains for regression tests and recovery. The published pages use the Cloudflare endpoints. Never commit keys, session credentials, invitation lists or the contents of `.local-salvo/`.

## Library features and invitation records

The dashboard opens newest first. Staff can browse shared Salvo folders, filter by exact tag, and star photos or videos in the grid or preview. Shared favorites stay in their original folders. The first star on an eligible image requests AI tagging within the configured monthly limit. Saved searches stay in the browser. Administrators can also manage albums, edit metadata, review private submissions and manage guest invitations.

The private tagged images in `/salvo-soccer/_system/upload-links` hold invitation metadata. They are hidden from the custom library. Keep these records intact to preserve invitations. Guest links default to 90 days and 200 files per folder. The server chooses the folder from the record and checks the current link version, expiration and folder count before authorizing a transfer.

For recovery, see the [previous hosting notes](https://github.com/anecdotal-media/salvo-soccer-upload/blob/bc82828/README.md).
