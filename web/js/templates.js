'use strict';
// Built-in starter designs. All layouts, wording and colour choices are original to this app.

(() => {
  const T = (o) => CC.make.text(o);
  const S = (o) => CC.make.shape(o);
  const L = (o) => CC.make.line(o);
  const I = (o) => CC.make.image(o);
  const C = (o) => CC.make.chart(o);
  const lin = (angle, ...cols) => ({ kind: 'linear', angle, stops: cols.map((c, i) => [i / (cols.length - 1), c]) });
  const rad = (...cols) => ({ kind: 'radial', stops: cols.map((c, i) => [i / (cols.length - 1), c]) });

  CC.TEMPLATES = [
    {
      id: 'neon-night', name: 'Night event poster', cat: 'Posters', w: 794, h: 1123, bg: lin(120, '#20104a', '#5b1a8c', '#e0407b'),
      items: () => [
        S({ shape: 'blob', x: 470, y: -90, w: 420, h: 400, fill: CC.withAlpha('#ffc75f', 0.85), rot: 20 }),
        S({ shape: 'ellipse', x: -120, y: 760, w: 420, h: 420, fill: CC.withAlpha('#ffb627', 0.55) }),
        S({ shape: 'sparkle', x: 610, y: 470, w: 90, h: 90, fill: '#fff' }),
        T({ x: 64, y: 330, w: 680, text: 'ROOFTOP\nNIGHTS', font: 'Futura', size: 104, weight: 800, color: '#ffffff', lh: 0.95, ls: 2 }),
        T({ x: 68, y: 610, w: 600, text: 'Live sets · Street food · Skyline views', font: 'Avenir Next', size: 30, weight: 500, color: '#ffe3f0' }),
        L({ x: 68, y: 680, w: 180, h: 20, stroke: '#ffc75f', strokeW: 6 }),
        T({ x: 68, y: 760, w: 600, text: 'FRIDAY 14 AUGUST\n8 PM – LATE', font: 'Avenir Next', size: 40, weight: 700, color: '#ffffff', lh: 1.25 }),
        T({ x: 68, y: 1000, w: 660, text: 'The Glasshouse Terrace · 22 Harbour Lane', font: 'Avenir Next', size: 24, color: '#ffd5e6' }),
      ],
    },
    {
      id: 'party-invite', name: 'Birthday invitation', cat: 'Invitations', w: 1080, h: 1350, bg: '#fff6ea',
      items: () => [
        S({ shape: 'ellipse', x: -160, y: -180, w: 560, h: 560, fill: '#ffc75f' }),
        S({ shape: 'ellipse', x: 760, y: 1040, w: 520, h: 520, fill: '#ff6f91' }),
        S({ shape: 'star', x: 860, y: 140, w: 120, h: 120, fill: '#ff6a3d', rot: 12 }),
        S({ shape: 'star', x: 120, y: 1080, w: 80, h: 80, fill: '#ffb627', rot: -10 }),
        T({ x: 140, y: 330, w: 800, text: "You're invited to", font: 'Snell Roundhand', size: 84, color: '#e0407b', align: 'center' }),
        T({ x: 90, y: 450, w: 900, text: "MAYA'S 7TH\nBIRTHDAY", font: 'Avenir Next', size: 130, weight: 800, color: '#2b1d4f', align: 'center', lh: 1 }),
        T({ x: 190, y: 760, w: 700, text: 'Saturday, 3 May · 2 PM', font: 'Avenir Next', size: 46, weight: 600, color: '#2b1d4f', align: 'center' }),
        T({ x: 190, y: 840, w: 700, text: 'Bouncy castle, cake and lots of games at\n18 Maple Close', font: 'Avenir Next', size: 34, color: '#5b4a7a', align: 'center', lh: 1.35 }),
        S({ shape: 'rounded', x: 340, y: 1010, w: 400, h: 96, fill: '#ff6a3d', radius: 48 }),
        T({ x: 340, y: 1032, w: 400, text: 'RSVP by 25 April', font: 'Avenir Next', size: 34, weight: 700, color: '#ffffff', align: 'center' }),
      ],
    },
    {
      id: 'clean-resume', name: 'Clean résumé', cat: 'Documents', w: 794, h: 1123, bg: '#ffffff',
      items: () => [
        S({ shape: 'rect', x: 0, y: 0, w: 260, h: 1123, fill: '#f1eefb' }),
        I({ x: 50, y: 56, w: 160, h: 160, mask: 'ellipse' }),
        T({ x: 36, y: 250, w: 190, text: 'CONTACT', font: 'Avenir Next', size: 15, weight: 700, color: '#ff6a3d', ls: 12 }),
        T({ x: 36, y: 282, w: 200, text: 'hello@example.com\n(555) 010-2030\nPortland, OR', font: 'Avenir Next', size: 15, color: '#3a3550', lh: 1.6 }),
        T({ x: 36, y: 400, w: 190, text: 'SKILLS', font: 'Avenir Next', size: 15, weight: 700, color: '#ff6a3d', ls: 12 }),
        T({ x: 36, y: 432, w: 200, text: 'Project planning\nVisual design\nCustomer research\nPublic speaking', font: 'Avenir Next', size: 15, color: '#3a3550', lh: 1.6, list: 'bullet' }),
        T({ x: 300, y: 64, w: 460, text: 'Jordan Rivers', font: 'Didot', size: 54, weight: 700, color: '#17181d' }),
        T({ x: 302, y: 140, w: 460, text: 'PRODUCT DESIGNER', font: 'Avenir Next', size: 17, weight: 600, color: '#ff6a3d', ls: 18 }),
        T({ x: 300, y: 196, w: 450, text: 'I turn messy problems into simple, friendly tools. Eight years of designing apps people enjoy using.', font: 'Avenir Next', size: 16, color: '#4d4863', lh: 1.55 }),
        L({ x: 300, y: 290, w: 450, h: 10, stroke: '#e3def5', strokeW: 2 }),
        T({ x: 300, y: 320, w: 450, text: 'EXPERIENCE', font: 'Avenir Next', size: 15, weight: 700, color: '#ff6a3d', ls: 12 }),
        T({ x: 300, y: 356, w: 450, text: 'Lead Designer — Brightside Studio\n2021 – now', font: 'Avenir Next', size: 18, weight: 600, color: '#17181d', lh: 1.4 }),
        T({ x: 300, y: 414, w: 450, text: 'Led a team of five designing a booking app used by 2 million people.\nCut checkout time in half after a full redesign.', font: 'Avenir Next', size: 15, color: '#4d4863', lh: 1.55, list: 'bullet' }),
        T({ x: 300, y: 540, w: 450, text: 'Designer — Northwind Labs\n2017 – 2021', font: 'Avenir Next', size: 18, weight: 600, color: '#17181d', lh: 1.4 }),
        T({ x: 300, y: 598, w: 450, text: 'Designed onboarding for three mobile apps.\nRan weekly user interviews and shared what we learned.', font: 'Avenir Next', size: 15, color: '#4d4863', lh: 1.55, list: 'bullet' }),
        T({ x: 300, y: 740, w: 450, text: 'EDUCATION', font: 'Avenir Next', size: 15, weight: 700, color: '#ff6a3d', ls: 12 }),
        T({ x: 300, y: 776, w: 450, text: 'BA Graphic Design — Lakeshore College\n2013 – 2017', font: 'Avenir Next', size: 17, weight: 600, color: '#17181d', lh: 1.4 }),
      ],
    },
    {
      id: 'quote-square', name: 'Quote card', cat: 'Social posts', w: 1080, h: 1080, bg: lin(135, '#0f3d3e', '#1b6b63'),
      items: () => [
        T({ x: 110, y: 120, w: 300, text: '“', font: 'Didot', size: 300, color: '#ffc75f', lh: 1 }),
        T({ x: 130, y: 380, w: 820, text: 'Small steps every day add up to big changes.', font: 'Didot', size: 78, color: '#ffffff', lh: 1.15 }),
        L({ x: 134, y: 760, w: 120, h: 16, stroke: '#ffc75f', strokeW: 5 }),
        T({ x: 134, y: 800, w: 700, text: 'NOTES TO SELF', font: 'Avenir Next', size: 28, weight: 600, color: '#b8e3d9', ls: 20 }),
      ],
    },
    {
      id: 'flash-sale', name: 'Flash sale', cat: 'Social posts', w: 1080, h: 1080, bg: '#ffe14d',
      items: () => [
        S({ shape: 'star8', x: 560, y: 80, w: 440, h: 440, fill: '#ff4d6d', rot: 8 }),
        T({ x: 610, y: 225, w: 340, text: '50%\nOFF', font: 'Impact', size: 96, color: '#ffffff', align: 'center', lh: 0.95, rot: 8 }),
        T({ x: 80, y: 520, w: 920, text: 'WEEKEND\nFLASH SALE', font: 'Impact', size: 150, color: '#17181d', lh: 0.95 }),
        T({ x: 84, y: 850, w: 800, text: 'Everything in store · Saturday & Sunday only', font: 'Avenir Next', size: 34, weight: 600, color: '#17181d' }),
        S({ shape: 'arrow', x: 84, y: 930, w: 150, h: 70, fill: '#17181d' }),
        T({ x: 260, y: 940, w: 600, text: 'shop.example.com', font: 'Avenir Next', size: 34, weight: 700, color: '#17181d' }),
      ],
    },
    {
      id: 'deck-title', name: 'Presentation title', cat: 'Presentations', w: 1920, h: 1080, bg: '#14122b',
      items: () => [
        S({ shape: 'ellipse', x: 1180, y: -260, w: 1000, h: 1000, fill: rad('#ff6a3d', CC.withAlpha('#ff6a3d', 0)) }),
        S({ shape: 'ring', x: 1420, y: 640, w: 320, h: 320, fill: '#ffb627' }),
        T({ x: 160, y: 340, w: 1200, text: 'Growing Together', font: 'Avenir Next', size: 140, weight: 800, color: '#ffffff' }),
        T({ x: 166, y: 540, w: 1100, text: 'Our plan for the year ahead', font: 'Avenir Next', size: 54, color: '#b9b2e6' }),
        L({ x: 166, y: 680, w: 220, h: 20, stroke: '#ff6f91', strokeW: 8 }),
        T({ x: 166, y: 860, w: 900, text: 'Team meeting · Spring', font: 'Avenir Next', size: 32, weight: 600, color: '#8a84b8', ls: 6 }),
      ],
    },
    {
      id: 'deck-agenda', name: 'Agenda slide', cat: 'Presentations', w: 1920, h: 1080, bg: '#fbfaff',
      items: () => [
        S({ shape: 'rect', x: 0, y: 0, w: 640, h: 1080, fill: lin(160, '#ff6a3d', '#ffb627') }),
        T({ x: 110, y: 420, w: 460, text: "Today's\nagenda", font: 'Avenir Next', size: 104, weight: 800, color: '#ffffff', lh: 1 }),
        T({ x: 780, y: 250, w: 1000, text: 'Where we are now\nWhat our customers told us\nThree big ideas\nTimeline and next steps\nQuestions', font: 'Avenir Next', size: 54, weight: 500, color: '#17181d', lh: 1.7, list: 'number' }),
      ],
    },
    {
      id: 'video-thumb', name: 'Video thumbnail', cat: 'Video', w: 1280, h: 720, bg: lin(90, '#ff6f91', '#ff9f45'),
      items: () => [
        I({ x: 700, y: 60, w: 520, h: 600, mask: 'blob', stroke: '#ffffff', strokeW: 10 }),
        T({ x: 60, y: 120, w: 660, text: '5 TIPS\nTHAT\nWORK', font: 'Impact', size: 150, color: '#ffffff', lh: 0.92, stroke: '#17181d', strokeW: 6 }),
        S({ shape: 'rounded', x: 60, y: 600, w: 380, h: 76, fill: '#17181d', radius: 16 }),
        T({ x: 60, y: 614, w: 380, text: 'BEGINNER FRIENDLY', font: 'Avenir Next', size: 34, weight: 800, color: '#ffe14d', align: 'center' }),
      ],
    },
    {
      id: 'biz-card', name: 'Business card', cat: 'Business', w: 336, h: 192, bg: '#17181d',
      items: () => [
        S({ shape: 'diamond', x: 260, y: 20, w: 52, h: 52, fill: lin(45, '#ffb627', '#ff6a3d') }),
        T({ x: 24, y: 34, w: 220, text: 'Sam Okafor', font: 'Avenir Next', size: 22, weight: 700, color: '#ffffff' }),
        T({ x: 24, y: 64, w: 220, text: 'Interior Designer', font: 'Avenir Next', size: 12, color: '#a9a3cf', ls: 8 }),
        T({ x: 24, y: 120, w: 280, text: 'sam@example.com\n(555) 014-7788', font: 'Avenir Next', size: 12, color: '#ffffff', lh: 1.5 }),
      ],
    },
    {
      id: 'cafe-menu', name: 'Café menu', cat: 'Documents', w: 816, h: 1056, bg: '#f7f1e6',
      items: () => [
        T({ x: 80, y: 70, w: 656, text: 'The Corner Café', font: 'Snell Roundhand', size: 76, color: '#6b3e26', align: 'center' }),
        T({ x: 80, y: 170, w: 656, text: 'MORNING MENU', font: 'Avenir Next', size: 20, weight: 700, color: '#a8724e', align: 'center', ls: 30 }),
        L({ x: 308, y: 214, w: 200, h: 10, stroke: '#d8c2a6', strokeW: 2 }),
        T({ x: 100, y: 270, w: 460, text: 'Toast & jam\nFluffy pancakes\nVeggie breakfast plate\nYogurt & berries\nCinnamon bun', font: 'Georgia', size: 26, color: '#3e2a1e', lh: 2 }),
        T({ x: 560, y: 270, w: 160, text: '4.50\n7.00\n9.50\n5.50\n3.75', font: 'Georgia', size: 26, color: '#3e2a1e', lh: 2, align: 'right' }),
        T({ x: 80, y: 620, w: 656, text: 'DRINKS', font: 'Avenir Next', size: 20, weight: 700, color: '#a8724e', align: 'center', ls: 30 }),
        T({ x: 100, y: 680, w: 460, text: 'Fresh coffee\nHot chocolate\nOrange juice\nHerbal tea', font: 'Georgia', size: 26, color: '#3e2a1e', lh: 2 }),
        T({ x: 560, y: 680, w: 160, text: '2.80\n3.20\n3.00\n2.50', font: 'Georgia', size: 26, color: '#3e2a1e', lh: 2, align: 'right' }),
        S({ shape: 'icon:coffee', x: 368, y: 940, w: 80, h: 80, fill: null, stroke: '#a8724e', strokeW: 4 }),
      ],
    },
    {
      id: 'certificate', name: 'Certificate', cat: 'Business', w: 1056, h: 816, bg: '#fffdf7',
      items: () => [
        S({ shape: 'rect', x: 30, y: 30, w: 996, h: 756, fill: null, stroke: '#c9a227', strokeW: 6 }),
        S({ shape: 'rect', x: 48, y: 48, w: 960, h: 720, fill: null, stroke: '#e6d08a', strokeW: 2 }),
        T({ x: 128, y: 120, w: 800, text: 'CERTIFICATE', font: 'Didot', size: 64, weight: 700, color: '#2b2a3d', align: 'center', ls: 20 }),
        T({ x: 128, y: 210, w: 800, text: 'OF ACHIEVEMENT', font: 'Avenir Next', size: 20, weight: 600, color: '#c9a227', align: 'center', ls: 40 }),
        T({ x: 128, y: 300, w: 800, text: 'This is proudly presented to', font: 'Georgia', size: 24, italic: true, color: '#6b6880', align: 'center' }),
        T({ x: 128, y: 350, w: 800, text: 'Alex Morgan', font: 'Snell Roundhand', size: 86, color: '#2b2a3d', align: 'center' }),
        L({ x: 328, y: 470, w: 400, h: 10, stroke: '#c9a227', strokeW: 2 }),
        T({ x: 178, y: 500, w: 700, text: 'for outstanding effort and creativity in the spring art program.', font: 'Georgia', size: 22, color: '#4d4a60', align: 'center', lh: 1.5 }),
        S({ shape: 'star8', x: 478, y: 610, w: 100, h: 100, fill: '#c9a227' }),
        T({ x: 150, y: 660, w: 260, text: 'Date', font: 'Avenir Next', size: 16, color: '#6b6880', align: 'center' }),
        L({ x: 170, y: 640, w: 220, h: 10, stroke: '#9d9ab0', strokeW: 1.5 }),
        T({ x: 646, y: 660, w: 260, text: 'Signature', font: 'Avenir Next', size: 16, color: '#6b6880', align: 'center' }),
        L({ x: 666, y: 640, w: 220, h: 10, stroke: '#9d9ab0', strokeW: 1.5 }),
      ],
    },
    {
      id: 'newsletter', name: 'Newsletter', cat: 'Documents', w: 816, h: 1056, bg: '#ffffff',
      items: () => [
        S({ shape: 'rect', x: 0, y: 0, w: 816, h: 180, fill: '#ffb627' }),
        T({ x: 60, y: 50, w: 600, text: 'The Neighbourhood Post', font: 'Georgia', size: 50, weight: 700, color: '#ffffff' }),
        T({ x: 62, y: 118, w: 600, text: 'ISSUE 12 · NEWS FROM AROUND THE BLOCK', font: 'Avenir Next', size: 15, weight: 600, color: '#e6fbff', ls: 14 }),
        I({ x: 60, y: 220, w: 696, h: 300, radius: 14 }),
        T({ x: 60, y: 550, w: 696, text: 'Community garden opens this month', font: 'Georgia', size: 34, weight: 700, color: '#17181d' }),
        T({ x: 60, y: 610, w: 330, text: 'After a year of planning, the new garden on Elm Street is ready. Everyone is welcome to plant, water and pick.\n\nVolunteer days are every Saturday morning.', font: 'Georgia', size: 16, color: '#3a3550', lh: 1.6 }),
        T({ x: 426, y: 610, w: 330, text: 'Bring gloves and a friend. Tools, seeds and lemonade will be waiting.\n\nQuestions? Leave a note in the box by the gate.', font: 'Georgia', size: 16, color: '#3a3550', lh: 1.6 }),
        S({ shape: 'rounded', x: 60, y: 880, w: 696, h: 110, fill: '#f1eefb', radius: 16 }),
        T({ x: 90, y: 912, w: 640, text: 'Next meeting: Thursday 7 PM at the library hall.', font: 'Avenir Next', size: 22, weight: 600, color: '#5b4bc4' }),
      ],
    },
    {
      id: 'story-promo', name: 'Story promo', cat: 'Social posts', w: 1080, h: 1920, bg: lin(180, '#120d2e', '#3a1f7a'),
      items: () => [
        I({ x: 120, y: 260, w: 840, h: 840, mask: 'arch' }),
        S({ shape: 'sparkle', x: 860, y: 180, w: 140, h: 140, fill: '#ffc75f' }),
        T({ x: 120, y: 1170, w: 840, text: 'NEW\nCOLLECTION', font: 'Futura', size: 112, weight: 800, color: '#ffffff', lh: 0.95 }),
        T({ x: 124, y: 1460, w: 800, text: 'Handmade ceramics, ready for your home.', font: 'Avenir Next', size: 42, color: '#cfc6ff', lh: 1.3 }),
        S({ shape: 'rounded', x: 124, y: 1640, w: 420, h: 110, fill: '#ffc75f', radius: 55 }),
        T({ x: 124, y: 1670, w: 420, text: 'Shop now', font: 'Avenir Next', size: 44, weight: 700, color: '#17181d', align: 'center' }),
      ],
    },
    {
      id: 'save-date', name: 'Save the date', cat: 'Invitations', w: 1080, h: 1350, bg: '#f4efe9',
      items: () => [
        S({ shape: 'arch', x: 190, y: 120, w: 700, h: 1110, fill: '#ffffff', stroke: '#c8b6a6', strokeW: 3 }),
        S({ shape: 'icon:flower', x: 490, y: 230, w: 100, h: 100, fill: null, stroke: '#b08968', strokeW: 3 }),
        T({ x: 240, y: 380, w: 600, text: 'SAVE THE DATE', font: 'Avenir Next', size: 30, weight: 600, color: '#b08968', align: 'center', ls: 40 }),
        T({ x: 240, y: 460, w: 600, text: 'Priya\n&\nDaniel', font: 'Snell Roundhand', size: 110, color: '#3d2c22', align: 'center', lh: 1.05 }),
        T({ x: 240, y: 860, w: 600, text: '21 · 09 · 2027', font: 'Didot', size: 58, color: '#3d2c22', align: 'center' }),
        T({ x: 240, y: 960, w: 600, text: 'Willow Barn, Lakeside', font: 'Avenir Next', size: 30, color: '#7d6a5c', align: 'center' }),
        T({ x: 240, y: 1040, w: 600, text: 'Invitation to follow', font: 'Georgia', size: 26, italic: true, color: '#a08c7d', align: 'center' }),
      ],
    },
    {
      id: 'stats', name: 'Stats infographic', cat: 'Business', w: 1080, h: 1080, bg: '#ffffff',
      items: () => [
        T({ x: 80, y: 80, w: 900, text: 'How we did this month', font: 'Avenir Next', size: 64, weight: 800, color: '#17181d' }),
        T({ x: 82, y: 170, w: 900, text: 'Visitors per day', font: 'Avenir Next', size: 28, color: '#6b6880' }),
        C({ x: 80, y: 250, w: 920, h: 460, chart: 'bar', data: 'Mon, 120\nTue, 180\nWed, 150\nThu, 240\nFri, 300\nSat, 210\nSun, 160', size: 22 }),
        S({ shape: 'rounded', x: 80, y: 780, w: 440, h: 200, fill: '#f1eefb', radius: 24 }),
        T({ x: 112, y: 810, w: 380, text: '1,360', font: 'Avenir Next', size: 80, weight: 800, color: '#ff6a3d' }),
        T({ x: 114, y: 912, w: 380, text: 'total visitors', font: 'Avenir Next', size: 26, color: '#4d4863' }),
        S({ shape: 'rounded', x: 560, y: 780, w: 440, h: 200, fill: '#e6f9fb', radius: 24 }),
        T({ x: 592, y: 810, w: 380, text: '+24%', font: 'Avenir Next', size: 80, weight: 800, color: '#139aab' }),
        T({ x: 594, y: 912, w: 380, text: 'compared to last month', font: 'Avenir Next', size: 26, color: '#4d4863' }),
      ],
    },
    {
      id: 'web-banner', name: 'Website banner', cat: 'Business', w: 1500, h: 500, bg: lin(100, '#14122b', '#2c2470'),
      items: () => [
        S({ shape: 'ellipse', x: 1120, y: -120, w: 520, h: 520, fill: CC.withAlpha('#ffb627', 0.35) }),
        S({ shape: 'ellipse', x: 1260, y: 200, w: 360, h: 360, fill: CC.withAlpha('#ff6f91', 0.4) }),
        T({ x: 100, y: 130, w: 1000, text: 'Ideas that light up a room', font: 'Avenir Next', size: 76, weight: 800, color: '#ffffff' }),
        T({ x: 104, y: 240, w: 900, text: 'Lamps and lighting, designed and made by hand.', font: 'Avenir Next', size: 32, color: '#c4bdf0' }),
        S({ shape: 'rounded', x: 104, y: 330, w: 260, h: 74, fill: '#ffc75f', radius: 37 }),
        T({ x: 104, y: 348, w: 260, text: 'Explore', font: 'Avenir Next', size: 30, weight: 700, color: '#17181d', align: 'center' }),
      ],
    },
    {
      id: 'collage', name: 'Photo collage', cat: 'Social posts', w: 1080, h: 1080, bg: '#ffffff',
      items: () => [
        I({ x: 40, y: 40, w: 640, h: 640, radius: 20 }),
        I({ x: 700, y: 40, w: 340, h: 310, radius: 20 }),
        I({ x: 700, y: 370, w: 340, h: 310, radius: 20 }),
        S({ shape: 'rounded', x: 40, y: 700, w: 1000, h: 340, fill: '#17181d', radius: 20 }),
        T({ x: 90, y: 760, w: 900, text: 'Weekend memories', font: 'Didot', size: 84, color: '#ffffff' }),
        T({ x: 92, y: 880, w: 900, text: 'Drop your photos into the frames above.', font: 'Avenir Next', size: 30, color: '#b9b2e6' }),
      ],
    },
  ];

  CC.TEMPLATE_CATS = ['All', ...new Set(CC.TEMPLATES.map((t) => t.cat))];

  CC.templatePage = (t) => {
    const p = CC.newPage(t.w, t.h);
    p.bg = CC.clone(t.bg);
    p.items = t.items();
    return p;
  };

  // Ready-made text styles for the Text panel
  CC.TEXT_STYLES = [
    { label: 'Add a heading', o: { text: 'Add a heading', size: 72, weight: 800, w: 700 } },
    { label: 'Add a subheading', o: { text: 'Add a subheading', size: 44, weight: 600, w: 600 } },
    { label: 'Add body text', o: { text: 'Add a little bit of body text', size: 26, weight: 400, w: 520, lh: 1.45 } },
    { label: 'Bullet list', o: { text: 'First point\nSecond point\nThird point', size: 28, w: 480, list: 'bullet', lh: 1.5 } },
  ];
  CC.FONT_PAIRS = [
    { head: { font: 'Didot', weight: 700 }, body: { font: 'Avenir Next', weight: 400 }, sample: 'Elegant' },
    { head: { font: 'Futura', weight: 800, upper: true, ls: 6 }, body: { font: 'Georgia', weight: 400 }, sample: 'BOLD STATEMENT' },
    { head: { font: 'Snell Roundhand', weight: 400 }, body: { font: 'Avenir Next', weight: 500 }, sample: 'Celebrate' },
    { head: { font: 'Impact', weight: 400, upper: true }, body: { font: 'Arial', weight: 400 }, sample: 'LOUD & CLEAR' },
    { head: { font: 'Georgia', weight: 700, italic: true }, body: { font: 'Gill Sans', weight: 400 }, sample: 'Story time' },
    { head: { font: 'Menlo', weight: 700 }, body: { font: 'Helvetica Neue', weight: 400 }, sample: 'build_mode' },
    { head: { font: 'Marker Felt', weight: 400 }, body: { font: 'Avenir Next', weight: 400 }, sample: 'Fun & friendly' },
    { head: { font: 'Copperplate', weight: 700, upper: true, ls: 10 }, body: { font: 'Baskerville', weight: 400 }, sample: 'CLASSIC' },
  ];

  CC.BG_PRESETS = [
    '#ffffff', '#f7f4ee', '#fff6ea', '#17181d', '#0f3d3e', '#ffe14d', '#ff6f91', '#ffb627',
    lin(135, '#ff6a3d', '#ffb627'), lin(120, '#20104a', '#e0407b'), lin(90, '#ff6f91', '#ff9f45'), lin(160, '#a1ffce', '#faffd1'),
    lin(180, '#120d2e', '#3a1f7a'), lin(45, '#fbc2eb', '#a6c1ee'), lin(135, '#f6d365', '#fda085'), rad('#ffffff', '#d7d0ff'),
    lin(90, '#0f2027', '#2c5364'), lin(135, '#e0c3fc', '#8ec5fc'), rad('#ffecd2', '#fcb69f'), lin(180, '#d4fc79', '#96e6a1'),
  ];

  CC.FILTER_PRESETS = [
    { name: 'Original', f: null },
    { name: 'Glow', f: { bright: 8, contrast: 10, sat: 25 } },
    { name: 'Mono', f: { gray: 100, contrast: 15 } },
    { name: 'Sunny', f: { warm: 30, bright: 6, sat: 10 } },
    { name: 'Frost', f: { warm: -30, sat: -10, bright: 4 } },
    { name: 'Faded', f: { fade: 60, sat: -25, contrast: -10 } },
    { name: 'Dusk', f: { sepia: 45, contrast: 12, vignette: 45 } },
    { name: 'Punch', f: { contrast: 35, sat: 45 } },
    { name: 'Dream', f: { blur: 2, bright: 10, fade: 25, sat: 10 } },
    { name: 'Noir', f: { gray: 100, contrast: 55, vignette: 60, bright: -6 } },
  ];
})();
