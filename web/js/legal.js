'use strict';
// The User Agreement and Privacy Policy shown on first start (and by the Windows installer, which
// gets its copy from this file when the app is built: see build.sh). Plain text: "## " starts a
// heading, "- " a bullet. The code is under the MIT License (see LICENSE). Raise `version` whenever
// the text changes so people are asked again.

CC.LEGAL = {
  version: 5,
  agreement: `EPIC PDF User Agreement

Version 5 · 31 December 2026
Made by CarbonViber.

## 1. The short version

- EPIC PDF is free and open source. You can use it, copy it, change it and share it, for anything.
- What you make with it is yours.
- It runs on your computer. There are no accounts, no ads and no tracking.
- It comes as it is, with no promises. Check its work and keep your own backups.

## 2. The license

EPIC PDF is released under the MIT License:

Copyright (c) 2026 CarbonViber

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The starter templates, graphics, icons and brushes that come with the app are under the same license. You can use them in the things you make, including things you sell, without naming anyone.

## 3. What you make is yours

Your designs, documents, pictures, videos and words belong to you and stay on your computer unless you choose to share them. Use only files you have the right to use.

A "video document" you save includes a small viewer from the app. Anyone you give the file to can use it.

## 4. Please check its work

- Spelling and grammar checks, text recognition, summaries, comparison and file conversion can be wrong or incomplete.
- After you black out or remove private information, open the exported file and make sure it is really gone.
- Password protection is the ordinary PDF lock. It is not strong security, and nobody can recover a password you forget.
- Automatic saving and version history are not a backup. Keep your own copies.

## 5. Other people's services

The web search window shows websites run by other people, under their own rules. Some features, such as spelling, text recognition and printing, are part of your computer's system.

## 6. Your rights

Nothing here takes away rights the law gives you where you live.

## 7. Questions

Ask on the project's public Issues page: github.com/officialstatebusiness/epic-pdf/issues. Anyone can read what is posted there, so leave out private information.`,

  privacy: `EPIC PDF Privacy Policy

Version 5 · 31 December 2026
Made by CarbonViber ("we", "us").

## 1. The short version

EPIC PDF runs on your computer. We do not collect, receive, sell or share any information about you or your work. The App has no accounts, no ads, no analytics and no tracking. The only part of it that uses the internet is the optional web search window (section 5), and what you do there goes to the websites you use, not to us. If you choose to edit a document together with others, that document goes to the people you let in, straight from your computer over your own network. Nothing about it reaches us.

## 2. What stays on your computer

- Your designs, documents and exported files, in the folders where you save them.
- An automatically saved copy of each design and document you have open (one for each tab), your settings, your library, saved versions and the list of recent files, in the App's own storage on your computer.
- A small speed log (how long screen updates took, the number of pages, the zoom level and the window size, with no content from your documents), kept on your computer so that slowdowns can be diagnosed. It is never sent anywhere. You can delete it at any time.
- The record that you accepted the User Agreement, and when.

Deleting the App and its storage folder removes all of this. Files you saved yourself stay where you put them.

## 3. What we receive

Nothing. The App does not send us your content, your settings, usage statistics, crash reports or identifiers. It sends a document to other people only while you are sharing it with them (see 'Editing together'). The App's own pages, where you design and write, are built so that they cannot load anything from, or send anything to, the internet. The web search window is a separate window and is described in section 5.

## 4. Features that use your system

Spelling and grammar checking, text recognition (OCR), fonts, printing, and playing or recording video use features that are part of your computer's system and run on your computer. On Windows the App is displayed by the system's built-in web component. Those system features are covered by the privacy policy of the company that makes your system, which may collect its own diagnostic information under your system settings. We do not receive it.

## 5. Web search

The App has an optional window for searching the web. It does nothing until you open it.

- When you search, the words you type are sent to the search site you picked, and the pages you open are loaded from the websites that host them, as in any web browser. Those sites receive what any website receives from a browser, such as your internet address, basic details about your device and what you searched for or opened, and they handle it under their own privacy policies. We do not receive any of it.
- When you click a link that leaves the search site, the App shows a card with the address it goes to and a small look-ahead of that page. To draw the look-ahead, the App loads that page with its scripts switched off, so that website is contacted before you decide whether to open it.
- The window keeps its cookies and other browsing data apart from the rest of your computer, in temporary storage that is thrown away when the App closes. It does not keep a history of your searches. Downloads are refused in that window.
- Your designs and documents are not sent anywhere by the search window. A web page only receives something of yours if you type or paste it into that page yourself.
- If you choose "Open in my browser", the page opens in your own web browser, under that browser's settings and privacy policy.

## 6. Editing together

- Sharing is off until you press Share. It ends when you stop it, at the time you picked if you set one, or when you close the App.
- While it is on, your computer answers on your own network. Anyone with the link can ask to join; nobody receives the document until you let that person in.
- People you let in receive the whole document: its text, pictures, comments and the names on them. They also see the names, cursors and changes of the others. You see the name each person typed; it is not checked.
- Chat messages go to everyone in the session, and people who join later also receive earlier messages.
- Someone who has received the document can keep a copy. Removing a person or stopping does not take back what they already have.
- What is shared is not encrypted. Someone else on the same network with the right tools could read it. Use it only on a network you trust, and not for documents that must stay secret.
- We run no server for this and receive nothing.

## 7. Files you share

A file you export or share (a PDF, a picture, a video document and so on) contains what you put in it, and may contain details such as the title, author and other document information you entered. Video documents are single files that play in a web browser from the file itself; they do not contact us.

## 8. Children

The App does not collect personal information from anyone, including children.

## 9. If you ask a question

Questions go on the project's public Issues page on GitHub: github.com/officialstatebusiness/epic-pdf/issues. Anyone can read what is posted there, and GitHub handles it under its own privacy policy. Leave out private information and private documents.

## 10. Your rights

Because we receive nothing from the App, we hold no information about you to give you, correct or delete. You can edit or delete what you post on GitHub there. You keep every privacy right the law gives you where you live.

## 11. Changes

If this policy changes, the new version will carry a new version number and date, and the App will show it to you.`,
};
