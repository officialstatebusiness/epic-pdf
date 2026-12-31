<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.jpg">
  <img src="docs/banner-light.jpg" alt="EPIC PDF: documents, spreadsheets, slides, designs, PDFs, photos and video in one app">
</picture>

# EPIC PDF

**One free desktop app for documents, spreadsheets, slides, designs, PDFs, photos and video.** Your work stays on your
computer unless you choose to share it. There's no account to make.

**[Download for Mac](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EPIC-PDF.dmg)** or [see it on the website](https://officialstatebusiness.github.io/epic-pdf/)

![A garden plan being written in EPIC PDF](docs/write.jpg)

## What it does

| To make | You can |
|---|---|
| **Documents** | Write letters, essays and reports. Opens and saves DOCX. |
| **Spreadsheets** | Keep budgets and lists, with sums and charts. Opens and saves XLSX and CSV. |
| **Slides** | Build a slideshow and present it, with speaker notes and a timer. |
| **Designs** | Lay out posters, cards and invitations from 197 starters. |
| **PDFs** | Change the words, fill in, sign and rearrange pages. |
| **Photos** | Use layers, retouching, filters and effects. |
| **Video** | Cut and join clips, add titles and music, and save a video. |

| | |
|---|---|
| ![A monthly budget with a chart](docs/sheet.jpg) | ![A birthday invitation being designed](docs/design.jpg) |
| ![A lake picture with words added](docs/photo.jpg) | ![Three clips and a title in the video editor](docs/video.jpg) |

## Work together

Share a document or a design, and people on the same Wi-Fi can join from their browser. You let each person in and choose
if they can edit, comment or only look.

![Maya's name shown at the place Maya is typing](docs/together.jpg)

> [!IMPORTANT]
> Sharing isn't encrypted, so use it only on a network you trust. Guests get the whole document and can keep a copy.

## Install

**Mac:** macOS 13 or newer, Apple silicon or Intel. [Download EPIC PDF 2.12](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EPIC-PDF.dmg), open it, and drag the app to
Applications. The app isn't registered with Apple, so your Mac will stop it the first time. If you trust it, open System
Settings, choose Privacy & Security, then Open Anyway.

**Windows:** Windows 10 or 11, 64-bit. The download is coming soon. The file isn't signed, so Windows may warn you: choose
More info, then Run anyway.

## Good to know

- The Windows version hasn't been tried on a real Windows PC yet.
- Spreadsheets can't be shared for working together yet.
- The computer that shares has to stay on with the document open.
- The menus come in English, Spanish, French, German, Portuguese, Italian, Chinese, Japanese and Korean.

## Build it yourself

You need a Mac with Apple's command line tools.

```bash
./build.sh
```

The app is saved in `build/`. `./build.sh check` also runs its self-test, and `./build.sh release` makes the download file.
The app's pages are plain JavaScript in `web/`, the Mac part is in `mac/` and the Windows part is in `windows/`.

## License and questions

EPIC PDF is free and open under the [MIT license](LICENSE): use it, change it, share it. Found a problem or have an idea?
[Open an issue](https://github.com/officialstatebusiness/epic-pdf/issues). Issues are public, so leave out anything private.

<sub>Made by CarbonViber. The pictures show the real app with made-up sample files.</sub>
