/** A rectangle in percent of the screenshot (physical left/top: screenshots don't mirror in RTL). */
export interface GuideRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GuideShot {
  src: string;
  width: number;
  height: number;
  /** The point the zoomed view centers on, in percent. */
  focus: { x: number; y: number };
  /** Magnification when zoomed in (1 = the screenshot's full width fills the frame). */
  zoom: number;
  /** "Click here" markers; `n` numbers them when a screen has several. */
  marks: { rect: GuideRect; n?: number }[];
}

/** Moodle: from the home page to the export link. Captions are `onboarding.moodle.guide.s1…s5`. */
export const MOODLE_GUIDE: (GuideShot | null)[] = [
  {
    src: "/onboarding/moodle/1-calendar-icon.png",
    width: 1702,
    height: 796,
    focus: { x: 45.5, y: 18 },
    zoom: 2.6,
    marks: [{ rect: { x: 43.2, y: 7.4, w: 4.7, h: 9.6 } }],
  },
  {
    src: "/onboarding/moodle/2-manage-calendars.png",
    width: 1421,
    height: 387,
    focus: { x: 78, y: 70 },
    zoom: 2.4,
    marks: [{ rect: { x: 76, y: 78.5, w: 15, h: 11 } }],
  },
  {
    src: "/onboarding/moodle/3-export-button.png",
    width: 1838,
    height: 747,
    focus: { x: 14, y: 62 },
    zoom: 2.8,
    marks: [{ rect: { x: 2.4, y: 62.5, w: 7.9, h: 7.5 } }],
  },
  {
    src: "/onboarding/moodle/4-get-url.png",
    width: 1577,
    height: 930,
    focus: { x: 60, y: 70 },
    zoom: 1.5,
    marks: [
      { n: 1, rect: { x: 62.8, y: 42.6, w: 8.4, h: 3.4 } },
      { n: 2, rect: { x: 48.6, y: 81, w: 22.6, h: 3.4 } },
      { n: 3, rect: { x: 49.7, y: 93, w: 21.3, h: 5.8 } },
    ],
  },
  null, // Copy the link: no screenshot, a drawn example.
];
