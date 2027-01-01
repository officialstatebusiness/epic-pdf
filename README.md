<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.jpg">
  <img src="docs/banner-light.jpg" alt="EPIC PDF: documents, spreadsheets, slides, designs, PDFs, photos and video in one app">
</picture>

# EPIC PDF

**One free desktop app for documents, spreadsheets, slides, designs, PDFs, photos and video.** Your work stays on your
computer unless you choose to share it. There's no account to make.

**[Download for Mac](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EPIC-PDF.dmg)**, **[Windows](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EPIC-PDF-Setup.exe)** or **[Linux](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EpicPDF-Linux.tar.gz)**, or [see it on the website](https://officialstatebusiness.github.io/epic-pdf/)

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

**Windows:** Windows 10 or 11, 64-bit. [Download the installer](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EPIC-PDF-Setup.exe) and open it, or get the
[ZIP](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EpicPDF-Windows.zip) to run it without installing. The file isn't signed, so Windows may warn you: if you
trust it, choose More info, then Run anyway. The app shows its pages with the WebView2 part of Windows, which Windows 11 and up-to-date
Windows 10 already have.

**Linux:** [Download EPIC PDF for Linux](https://github.com/officialstatebusiness/epic-pdf/releases/download/v2.12/EpicPDF-Linux.tar.gz). Unpack it and run `./install.sh`. It installs for you only, needs no administrator
password, and tells you if something is missing. EPIC PDF needs Python 3.8 or newer, GTK 3, WebKitGTK and Poppler from your
system:

```bash
# Debian, Ubuntu
sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1 gir1.2-poppler-0.18
# Fedora
sudo dnf install python3-gobject python3-cairo gtk3 webkit2gtk4.1 poppler-glib
# Arch
sudo pacman -S python-gobject python-cairo gtk3 webkit2gtk-4.1 poppler-glib
```

Two more are optional: Tesseract reads the words in pictures and scans, and LibreOffice opens DOC, RTF and ODT files.
`~/.local/lib/epic-pdf/uninstall.sh` removes the app and leaves your documents.

## Good to know

- The Windows and Linux versions are new. They pass automatic tests on GitHub's Windows and Linux computers, but nobody
  has used them day to day yet, so expect some rough edges.
- Some things work only in the Mac app: starting a shared session (people can join from any computer's browser), having
  several windows, and cutting out the subject of a photo. On Windows, the pages of a PDF open as pictures, so their words
  can't be changed, and DOC, RTF and ODT files don't open. On both, a PDF with a password or bookmarks is saved with its
  pages as pictures.
- Spreadsheets can't be shared for working together yet.
- The computer that shares has to stay on with the document open.
- The menus come in English, Spanish, French, German, Portuguese, Italian, Chinese, Japanese and Korean.

## Build it yourself

You need a Mac with Apple's command line tools.

```bash
./build.sh            # the Mac app
./build.sh windows    # the Windows app and its installer (needs the .NET 9 SDK; also works on Windows, in Git Bash)
./build.sh linux      # the Linux download (needs Python 3; also works on Linux)
```

The app is saved in `build/`. `./build.sh check` also runs its self-test, and `./build.sh release` makes the download file.
The app's pages are plain JavaScript in `web/`, the Mac part is in `mac/`, the Windows part is in
`windows/` and the Linux part is in `linux/`. On GitHub, `.github/workflows/desktop.yml` builds the Windows and Linux apps,
starts them and tries them out.

## License and questions

EPIC PDF is free and open under the [MIT license](LICENSE): use it, change it, share it. Found a problem or have an idea?
[Open an issue](https://github.com/officialstatebusiness/epic-pdf/issues). Issues are public, so leave out anything private.

<sub>Made by CarbonViber. The pictures show the real app with made-up sample files.</sub>
