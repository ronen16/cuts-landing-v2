// The offer: one episode to try, the gifts that come with it, and the clock.

const OFFER_STEPS = [
  { title: "מקליטים פרק היכרות", text: "באים לאולפן לפרק אחד, בלי להתחייב מראש לתהליך ארוך." },
  { title: "מקבלים את התוצאה", text: "פרק מלא ערוך ומוכן לפרסום + 2 רילסים לרשתות." },
  { title: "הבחירה בידיים שלכם", text: "ממשיכים לעונה או שנפרדים בחיוך :)" },
];

const GIFTS = [
  {
    title: "פגישת אסטרטגיית תוכן אישית",
    text: "נשב יחד לפגישת אסטרטגיה שבה נבין איך נכון להפוך פודקאסט לנכס עבור העסק שלכם.",
    worth: "1,500 ₪",
  },
  {
    title: "מדריך דיגיטלי: איך מכינים פרק שמוכר",
    text: "כל מה שצריך לדעת לפני ההקלטה: שאלות, מבנה, ואיך לגרום לאורח לדבר על מה שמעניין את הקהל.",
    worth: "290 ₪",
  },
  {
    title: "מדריך דיגיטלי: פתיחת פודקאסט בכל הפלטפורמות",
    text: "מדריך מלא להעלאה והגדרה בכל הפלטפורמות בפעם הראשונה: Spotify, Apple, YouTube.",
    worth: "220 ₪",
  },
  {
    title: "מדריך דיגיטלי: איך עובדים עם ManyChat",
    text: "הגדרה מלאה של אוטומציה שמביאה לידים מהפודקאסט ישירות לוואטסאפ, צעד אחר צעד.",
    worth: "250 ₪",
  },
];

// One clock for every visitor: it shows 96 hours, and when it gets to 12 it goes back to 96.
const HOUR_MS = 3600000;
const CLOCK_FROM_MS = 96 * HOUR_MS;
const CLOCK_ROUND_MS = 84 * HOUR_MS;
const CLOCK_FIRST_ROUND = Date.UTC(2026, 0, 5);

function timeLeft(now) {
  const passed = (((now - CLOCK_FIRST_ROUND) % CLOCK_ROUND_MS) + CLOCK_ROUND_MS) % CLOCK_ROUND_MS;
  const seconds = Math.floor((CLOCK_FROM_MS - passed) / 1000);
  return {
    hours: Math.floor(seconds / 3600),
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}

function Countdown() {
  const [box, near] = useNear("0px");
  const [left, setLeft] = React.useState(() => timeLeft(Date.now()));
  React.useEffect(() => {
    if (!near) return;
    const tick = setInterval(() => setLeft(timeLeft(Date.now())), 1000);
    return () => clearInterval(tick);
  }, [near]);
  const parts = [["שעות", left.hours], ["דקות", left.minutes], ["שניות", left.seconds]];
  return (
    <div className="clock" ref={box}>
      <p className="subtitle">ההטבה נגמרת ברגע שהשעון מגיע לאפס.</p>
      <div role="timer">
        <ul className="clock__time" dir="ltr">
          {parts.map(([label, value]) =>
            <li key={label}><b>{String(value).padStart(2, "0")}</b><span>{label}</span></li>
          )}
        </ul>
      </div>
    </div>
  );
}

function Gifts() {
  return (
    <div className="gifts">
      <p className="kicker">
        <b>השבוע בלבד</b> <span>הבונוסים האלה ניתנים רק למי שמשאיר פרטים השבוע</span>
      </p>
      <h3 className="title">סוגרים השבוע, מקבלים גם את זה.</h3>
      <p className="text">4 בונוסים בחינם שיעזרו לכם להפיק את המקסימום מהפודקאסטים שלכם.</p>
      <ul className="gifts__list">
        {GIFTS.map((gift, i) =>
          <li key={gift.title} className="card">
            <p className="gift__number">בונוס {i + 1}</p>
            <h4 className="gift__title">{gift.title}</h4>
            <p>{gift.text}</p>
            <p className="gift__price"><s>שווי {gift.worth}</s> <b>חינם</b></p>
          </li>
        )}
      </ul>
    </div>
  );
}

// The struck line is a joke about small print. Read aloud, without its line, it would be the
// opposite of the promise, so only the promise is read.
function MoneyBack() {
  return (
    <div className="statement">
      <p className="text">ובגלל שאנחנו כל כך בטוחים במה שאתם הולכים לקבל אצלנו</p>
      <h3 className="statement__text">
        <span>אם לא תהיו מרוצים מהשירות והתוצרים שלנו</span>
        <span>תקבלו החזר כספי מלא על פרק ההיכרות</span>
      </h3>
      <p className="text">
        <s aria-hidden="true">בכפוף לתקנון · בניכוי דמי טיפול · ט.ל.ח</s>
        <span>בלי אותיות קטנות · בלי שאלות</span>
      </p>
    </div>
  );
}

function Guarantee() {
  return (
    <section id="how" className="part">
      <div className="wrap">
        <p className="kicker">מבצע לזמן מוגבל</p>
        <h2 className="title">
          <span>פרק היכרות ללא התחייבות.</span>
          <span>אפס סיכון.</span>
        </h2>
        <p className="text">אל תאמינו לנו, תבדקו את התוצרים שלנו :)</p>
        <ol className="items items--three">
          {OFFER_STEPS.map((step) =>
            <li key={step.title}>
              <h3 className="items__title">{step.title}</h3>
              <p>{step.text}</p>
            </li>
          )}
        </ol>
        <dl className="outcomes">
          <div>
            <dt>אם לא אהבתם</dt>
            <dd>בסדר גמור ונאחל לכם בהצלחה בהמשך :)</dd>
          </div>
          <div>
            <dt>אם אהבתם</dt>
            <dd>נתחיל לבנות יחד את נכס האמון של העסק שלכם!</dd>
          </div>
        </dl>
        <Gifts />
        <MoneyBack />
        <Countdown />
      </div>
    </section>
  );
}
