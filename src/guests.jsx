// Two rows of guests filmed in the studio, moving past each other.

// The editor crops a picture inside its tile: how much it is enlarged, and how far it is moved, in
// percent, from the middle.
const DEFAULT_GUESTS_ROW1 = ["01", "02", "03", "04", "05", "06"].map((n) => (
  { src: `assets/guests/guest-${n}.jpg`, scale: 1, offsetX: 0, offsetY: 0 }
));
const DEFAULT_GUESTS_ROW2 = [];

// Under 1 a picture would no longer cover its tile.
function clampGuestTransform(scale, offsetX, offsetY) {
  const within = (value, low, high) => Math.max(low, Math.min(high, value));
  return {
    scale: within(Number(scale) || 1, 1, 3),
    offsetX: within(Number(offsetX) || 0, -50, 50),
    offsetY: within(Number(offsetY) || 0, -50, 50),
  };
}

// Read by the editor's guests window (admin.jsx).
window.__cutsGuestsRow1 = DEFAULT_GUESTS_ROW1;
window.__cutsGuestsRow2 = DEFAULT_GUESTS_ROW2;
window.__cutsClampGuestTransform = clampGuestTransform;

// A tall tile is up to 176 px wide and a wide one up to 462, while a picture from Drive is
// published at 1600 px, over a megabyte each. Asking for less here outlives the next publish.
const TALL_PICTURE_PX = 480;
const WIDE_PICTURE_PX = 800;

function guestImageSrc(src, px) {
  const url = (window.__cutsDriveUrlToImage && window.__cutsDriveUrlToImage(src)) || src;
  return url
    .replace(/([?&]sz=w)\d+/, `$1${px}`)
    .replace(/(googleusercontent\.com\/d\/[^=?]+=w)\d+/, `$1${px}`);
}

function GuestTile({ item, tall, copy, shown }) {
  const { scale, offsetX, offsetY } = clampGuestTransform(item.scale, item.offsetX, item.offsetY);
  // A tall tile shows a slice of a wide picture, so the slice is chosen. A wide tile shows all of
  // its picture, so the picture itself is moved.
  const crop = tall
    ? { objectPosition: `${50 + offsetX}% ${50 + offsetY}%`, transform: `scale(${scale})` }
    : { transform: `translate(${offsetX}%, ${offsetY}%) scale(${scale})` };
  return (
    <li className="guest" aria-hidden={copy ? "true" : undefined}>
      {shown &&
        <img
          src={guestImageSrc(item.src, tall ? TALL_PICTURE_PX : WIDE_PICTURE_PX)}
          alt=""
          decoding="async"
          draggable="false"
          style={crop} />}
    </li>
  );
}

// The row holds its guests three times and moves by one of the three, so its end is never seen.
const ROW_COPIES = 3;
const FEWEST_IN_ROW = 3;

function GuestRow({ items, tall, shown }) {
  if (!items.length) return null;
  const set = items.length < FEWEST_IN_ROW ? [...items, ...items, ...items] : items;
  return (
    <ul className={tall ? "guest-row guest-row--tall" : "guest-row guest-row--wide"}>
      {Array.from({ length: ROW_COPIES }).flatMap((_, copy) =>
        set.map((item, i) =>
          <GuestTile key={`${copy}-${i}`} item={item} tall={tall} copy={copy > 0} shown={shown} />)
      )}
    </ul>
  );
}

const PICTURES_AFTER_LOAD_MS = 2500;

// All the pictures come together, a moment after the page itself or when the visitor gets near:
// Drive takes about a second for each, and one that comes late would show an empty tile passing by.
function useGuestPictures(near) {
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    let timer = null;
    const wait = () => { timer = setTimeout(() => setShown(true), PICTURES_AFTER_LOAD_MS); };
    if (document.readyState === "complete") wait();
    else window.addEventListener("load", wait, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", wait);
    };
  }, []);
  return shown || near;
}

function shownGuests(saved, defaults, hidden) {
  const off = new Set(hidden || []);
  const guests = Array.isArray(saved) && saved.length ? saved : defaults;
  return guests.filter((guest) => guest && guest.src && !off.has(guest.src));
}

function GuestStrip({ admin }) {
  const [box, near] = useNear("1500px");
  const shown = useGuestPictures(near);
  return (
    <section className="part">
      <div className="wrap">
        <h2 className="title">כאן אנחנו הופכים מומחים למותגים.</h2>
      </div>
      <div className="guests" ref={box}>
        <GuestRow
          tall
          items={shownGuests(admin.guestsRow1Items, DEFAULT_GUESTS_ROW1, admin.hiddenGuestsRow1)}
          shown={shown} />
        <GuestRow
          items={shownGuests(admin.guestsRow2Items, DEFAULT_GUESTS_ROW2, admin.hiddenGuestsRow2)}
          shown={shown} />
      </div>
      <div className="wrap">
        <div className="statement">
          <p className="kicker">השורה התחתונה</p>
          <p className="statement__text">
            אתם יכולים להמשיך לרדוף אחרי כל ליד, לשרוף תקציב על מודעות, להתחרות על מחיר ולקוות
            שיזכרו אתכם. או שאפשר לבנות נכס שעובד בשבילכם 24/7, שמסביר מי אתם ולמה דווקא אתם,
            גם כשאתם ישנים.
          </p>
          <p className="text">וכדי שתתחילו לבנות אותו כמו שצריך, הכנו לכם הצעה שלא תחזור.</p>
        </div>
      </div>
    </section>
  );
}
