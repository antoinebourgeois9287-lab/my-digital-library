# My Digital Library (PWA)

A mobile-first React + TypeScript + Tailwind CSS Progressive Web App for Android and Chromebooks with ISBN barcode scanning, automatic Google Books metadata lookup, Google Sheets sync, and offline queuing.

## Features

- **ISBN Barcode Scanner (`html5-qrcode`)**: Reads ISBN-10 and ISBN-13 barcodes via device camera (or manual entry), checks for duplicates, and autofills Title, Author, Language, Page Count, Genre, and Cover from the Google Books API (with Open Library fallback).
- **Book Entry / Edit Form**: Reading status toggle (`Not Read` / `Reading` / `Finished`), editable Language, Genre/Kind, Number of Pages, and Planned / Started / Finished dates.
- **Google Sheets Sync**: Direct browser OAuth via Google Identity Services writing to `Sheet1!A:L` (`Barcode / ISBN`, `Title`, `Author`, `Language`, `Number of Pages`, `Kind / Genre`, `Read Status`, `Plan to Read Date`, `Date Started`, `Date Finished`, `Notes / Cover Image URL`, `DIgital Link`).
- **Library Gallery & List View**: Searchable and filterable by status (`Finished`, `Reading`, `Planned`, `Not Read`) and genre, with Gallery/List layout switching.
- **PWA & Offline Queue**: Installable standalone app (`#0F172A` theme, responsive & maskable icons, offline fallback page) that caches offline-scanned ISBNs and syncs automatically when back online.

## Local Development

```bash
cp .env.example .env
npm install
npm run dev
```

## Google OAuth Origin Setup

In **Google Cloud Console → Credentials → OAuth 2.0 Client ID**, add your HTTPS deployment origin under **Authorized JavaScript origins**:
- GitHub Pages: `https://antoinebourgeois9287-lab.github.io`
- Local dev: `http://localhost:5173`

## Automatic Deployment

Pushes to `main` trigger [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) to build and deploy the PWA to GitHub Pages over HTTPS.
