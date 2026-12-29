// The page: its first screen, its sections, and the order they stand in (BoldVariation, below).

// The studio's room as it is on the studio's own site, cut for a phone and for a wide screen.
const roomPictures = (kind, widths) =>
  widths.map((w) => `assets/studio/room-${kind}-${w}.webp ${w}w`).join(", ");
const ROOM = "האולפן של CUTS בפתח תקווה: שולחן עם שני מיקרופונים, שני כיסאות, מנורות כדור"
  + " וקיר עץ עם מסך";

function Hero({ onCTAClick }) {
  const { title, line } = window.__cutsHeadline;
  const audience = window.__cutsAudienceHeadline;
  const headline = audience ? `${audience.greeting}\n${audience.accent}` : title;
  return (
    <section className="hero">
      <div className="hero__words">
        <h1 className="hero__title">{headline}</h1>
        <p className="hero__line">{line}</p>
        <MainButton onPress={onCTAClick}>אני רוצה תוכן שבונה אמון</MainButton>
        <p className="hero__small dotted">
          <span>אין שיחת מכירה לוחצת</span>
          <span>שיחת אבחון של 30 דקות, ללא עלות</span>
          <span>נחזור אליכם בהקדם</span>
        </p>
      </div>
      <picture className="hero__photo">
        <source
          media="(min-width: 601px)"
          srcSet={roomPictures("wide", [960, 1440, 1920, 2786])}
          sizes="calc(130vh - 94px)" />
        <img
          src="assets/studio/room-phone-860.webp"
          srcSet={roomPictures("phone", [860, 1284])}
          sizes="100vw"
          width="860"
          height="903"
          alt={ROOM}
          fetchpriority="high" />
      </picture>
    </section>
  );
}

function Item({ title, children }) {
  return (
    <li>
      <h3 className="items__title">{title}</h3>
      <p>{children}</p>
    </li>
  );
}

// ---------- the problem ----------

function MarketNumber({ number, title, children }) {
  return (
    <li>
      <p className="numbers__number" dir="ltr">{number}</p>
      <h3 className="items__title">{title}</h3>
      <p>{children}</p>
    </li>
  );
}

const LEAD_PRICES = [
  { year: "2022", text: "שילמתם 10₪ לליד", price: 10 },
  { year: "2027", text: "תשלמו 300₪+ לליד", price: 300 },
];

// Each bar is as long as its sum. The years between have no sum of their own, so none is drawn.
function LeadPrices() {
  const highest = Math.max(...LEAD_PRICES.map(({ price }) => price));
  return (
    <figure className="prices">
      <figcaption>מחיר ליד ממוצע</figcaption>
      <ul>
        {LEAD_PRICES.map(({ year, text, price }) =>
          <li key={year}>
            <p><span>{year}</span> <b>{text}</b></p>
            <div className="prices__bar" style={{ width: `${(price / highest) * 100}%` }} />
          </li>
        )}
      </ul>
    </figure>
  );
}

function Problem() {
  return (
    <section className="part">
      <div className="wrap">
        <p className="kicker">אזהרה · המציאות החדשה של 2026</p>
        <h2 className="title">
          <span>המשחק של הפרסום הממומן השתנה.</span>
          <span>מי שלא מבין את זה, ימשיך לשלם יותר ולסגור פחות.</span>
        </h2>
        <p className="text">הנתונים מהשנה האחרונה לא משאירים מקום לפרשנות.</p>
        <ul className="numbers">
          {/* Google Ads against the year before (WordStream, 2024) */}
          <MarketNumber number="+25%" title="עליית מחיר ליד בגוגל">
            כל שנה אתם משלמים יותר ומקבלים לידים פחות רלוונטיים.
          </MarketNumber>
          {/* The average between businesses (WebFX) */}
          <MarketNumber number="2.23%" title="אחוז המרה ממוצע ב-B2B">
            מתוך 100 אנשים שרואים את המודעה, 98 גוללים הלאה בלי לעצור.
          </MarketNumber>
          <MarketNumber number="96%" title="נוטשים את האתר שלכם">
            מתוך 100 אנשים שנכנסים, 96 עוזבים בלי להשאיר פרטים.
          </MarketNumber>
        </ul>
        <div className="market">
          <div className="market__words">
            <p>
              אנחנו יודעים שאתם מרגישים את זה עכשיו. מחירי הלידים מזנקים, אחוזי ההמרה צונחים.
              הקהל שלכם גולל הלאה לפני שהם בכלל יודעים מי אתם.
            </p>
            <p>
              זה לא מצב זמני, מחירי הלידים עולים כל שנה ואין סיבה שזה יעצור.
              כל עוד אתם משלמים על תשומת לב, מישהו אחר יכול להציע יותר ולקחת אותה מכם.
            </p>
            <p className="subtitle">יש רק דרך אחת לצאת מהמשחק הזה.</p>
          </div>
          <LeadPrices />
        </div>
      </div>
    </section>
  );
}

// ---------- the answer ----------

function Pillar({ title, story, children }) {
  return (
    <li>
      <h3 className="subtitle">{title}</h3>
      <p>{children}</p>
      <div>
        <p className="pillars__label">תרחיש אמיתי</p>
        <ol>{story.map((step) => <li key={step}>{step}</li>)}</ol>
      </div>
    </li>
  );
}

function Solution() {
  return (
    <section className="part">
      <div className="wrap">
        <h2 className="title">
          <span>מפסיקים למכור בכוח</span>
          <span>גורמים ללקוחות לבוא אליכם.</span>
        </h2>
        <p className="text">
          פודקאסט הוא הכלי השיווקי היחיד שמייצר שלושה דברים בו-זמנית, שאף פורמט אחר לא נותן:
        </p>
        <ul className="pillars">
          <Pillar title="קשר אישי עמוק" story={[
            "לקוח מאזין בדרך לעבודה.",
            "שומע אתכם נאבקים בסוגיה שגם הוא נאבק בה.",
            "מרגיש שהוא מכיר אתכם חודשים לפני פגישה.",
          ]}>
            30 עד 60 דקות שבהן הלקוח הפוטנציאלי שומע אתכם מדברים, חושבים, מתלבטים, צוחקים.
            הוא מתחיל להרגיש שהוא מכיר אתכם. לא כספק, כבן אדם.
          </Pillar>
          <Pillar title="ביסוס סמכות מקצועית" story={[
            "פרק על טעות נפוצה בתחום שלכם.",
            "לקוח מגגל את הבעיה, מוצא את הפרק.",
            "הוא פונה אליכם, לא למתחרה.",
          ]}>
            כל פרק אתם מנתחים, משתפים ידע, מראיינים. הלקוח כבר לא מחפש ״מי יעשה לי את זה״.
            הוא מחפש דווקא אתכם.
          </Pillar>
          <Pillar title="אמון שנבנה לאורך זמן" story={[
            "״שמעתי את הפרק על…״.",
            "במקום ״תשכנעו אותי למה אתם״.",
            "שיחת מכירה הופכת לשיחת הצטרפות.",
          ]}>
            עד שהלקוח מגיע לשיחת מכירה, הוא כבר ״מכיר אתכם מהפודקאסט״.
            90% מעבודת השכנוע כבר קרתה, הוא בא להצטרף.
          </Pillar>
        </ul>
        <div className="statement">
          <p className="kicker">השורה התחתונה</p>
          <p className="statement__text">
            זה בדיוק ההבדל בין לקוח שמתמקח על כל שקל, ללקוח ששואל ״איך אפשר לשלם?״
          </p>
        </div>
      </div>
    </section>
  );
}

// ---------- who it suits ----------

function Side({ title, text, points }) {
  return (
    <div className="card">
      <h3 className="subtitle">{title}</h3>
      <p>{text}</p>
      <ul className="plain-list">{points.map((point) => <li key={point}>{point}</li>)}</ul>
    </div>
  );
}

function WhoItsFor({ onCTAClick }) {
  return (
    <section className="part">
      <div className="wrap">
        <h2 className="title">
          <span>פודקאסט לא מתאים לכולם.</span>
          <span>אבל אם אתם כאן כנראה שזה בדיוק בשבילכם.</span>
        </h2>
        <ul className="items">
          <Item title="יועצים ומומחים שמוכרים שירות יקר">
            לקוח שמגיע אחרי 10 פרקים שווה פי 3 מליד קר. הוא כבר מאמין לכם לפני שדיברתם.
          </Item>
          <Item title="בעלי עסקים עם מחזור מכירות ארוך">
            כל ליד קר עולה לכם זמן וכסף. פודקאסט מחמם אותו לפני שהוא מגיע אליכם.
          </Item>
          <Item title="חברות טכנולוגיה שרוצים לבנות מותג">
            שרוצים שהשוק יכיר אותם, ולא רק את השירות שהם מוכרים.
          </Item>
          <Item title="אנשי מקצוע שהמוניטין שלהם יקר">
            עורכי דין, רואי חשבון, יועצים וכו', שהמוניטין שלהם שווה יותר מכל פרסומת.
          </Item>
        </ul>
        <div className="sides">
          <Side
            title="לא בשבילכם"
            text="אם אתם מוכרים מוצר שצריך להסביר ב-30 שניות, פודקאסט הוא לא הכלי הנכון."
            points={[
              "מוצרים שמוכרים בנפח גדול ומחיר נמוך",
              "עסקים שצריכים תוצאות מיידיות בלבד",
              "קמפיינים שרצים פחות מ-48 שעות",
              "קהל שלא מתחבר לפורמט, רק מסרטון",
            ]} />
          <Side
            title="זה בשבילכם"
            text={"אם אתם מוכרים אמון, ניסיון, או ידע, ואין לכם כלי שעובד בשבילכם 24/7"
              + " בלי לשלם על כל קליק."}
            points={[
              "מחזור מכירה ארוך שרוצים לקצר",
              "מותג אישי שרוצים לבנות לאורך זמן",
              "קהל יעד מוגדר שיודעים מה הוא צריך",
              "רוצים לקוחות שמגיעים מוכנים לקנות",
            ]} />
        </div>
        <div className="ask">
          <p>לא בטוחים לאיזה צד אתם שייכים? נגיד לכם בשיחה.</p>
          <MainButton onPress={onCTAClick}>בואו נבדוק יחד</MainButton>
        </div>
      </div>
    </section>
  );
}

// ---------- how it works, what is included, questions ----------

function HowItWorks() {
  return (
    <section className="part">
      <div className="wrap">
        <h2 className="title">
          <span>שלושה שלבים.</span>
          <span>ואתם כמעט לא מרגישים את זה.</span>
        </h2>
        <ol className="items items--three">
          <Item title="אסטרטגיה ופורמט">
            פגישה של שעתיים בה אנחנו יורדים לעומק של העסק שלכם: מי הלקוח, מה הכאבים שלו, מה השאלות
            שהוא שואל בראש לפני שהוא מחליט לקנות, מה המיצוב שלכם. מתוך זה בונים פורמט פודקאסט שעושה
            שני דברים יחד: מעניין לצפייה, ומייצר לידים.
          </Item>
          <Item title="יום צילום מרוכז">
            יום אחד של צילום הוא 4 עד 6 פרקים. שעות ספורות בחודש, ואתם עם תוכן לחצי שנה קדימה.
            בלי להקדיש את החיים, בלי לשבש את היומן.
          </Item>
          <Item title="עריכה והעלאה">
            אנחנו לוקחים את החומר הגולמי ומחזירים לכם פרקים מלאים, רילסים, טאמבניילים, קופי, לוח
            הפצה. אתם מאשרים, ואנחנו מעלים לכל המקומות. אתם ממשיכים לעשות את מה שאתם טובים בו.
          </Item>
        </ol>
      </div>
    </section>
  );
}

function Services() {
  return (
    <section id="why" className="part">
      <div className="wrap">
        <h2 className="title">
          <span>אתם מדברים.</span>
          <span>אנחנו דואגים לכל השאר.</span>
        </h2>
        <p className="text">
          אתם לא צריכים ציוד יקר, או לחפש עורכי וידאו, צלמים ומעצבים. אנחנו בונים את כל השרשרת.
        </p>
        <ul className="items">
          <Item title="צילום ותאורה מקצועית">
            צילום מקצועי עם מספר מצלמות וסאונד נקי, אפילו מתאימים את התאורה לצבעי המותג שלכם.
            ואתם יוצאים עם תוכן שנראה כמו תוכנית בנטפליקס.
          </Item>
          <Item title="עריכת פרקים מלאים">
            כל פרק עובר עריכה מקצועית וקפדנית: חיתוכים, מוזיקה, ניתוב זוויות ועריכת צבע וסאונד.
            פרק שתצלמו היום ימשיך להביא לקוחות גם עוד שנתיים.
          </Item>
          <Item title="רילסים וסרטונים קצרים">
            מכל פרק אנחנו נוציא את הרילסים הכי טובים ונהפוך את הפודקאסט שלכם למכונת תוכן שתמשיך
            להביא לכם עוקבים, קהל, צופים לפרקים המלאים, והכי חשוב לקוחות משלמים.
          </Item>
          <Item title="טאמבניילים וכותרות">
            טאמבניילים הם הפנים של הפרקים שלכם, זה מה שקובע אם אנשים יכנסו לצפות בפרקים או לא.
            אנחנו נעצב לכם טאמבניילים מושכים לפי המיתוג שלכם שיגרמו לאנשים ללחוץ דווקא על הפרק שלכם.
          </Item>
        </ul>
      </div>
    </section>
  );
}

function Question({ q, open, children }) {
  return (
    <details open={open}>
      <summary>{q}</summary>
      <p>{children}</p>
    </details>
  );
}

function Questions() {
  return (
    <section id="faq" className="part">
      <div className="wrap questions">
        <h2 className="title">שאלות נפוצות</h2>
        <div className="questions__list">
          <Question q="איפה האולפן נמצא?" open>
            בפתח תקווה, שחם 8, צמוד למגדלי בסר CITY. נגיש מאוד בתחבורה ציבורית עם רכבת קלה,
            ויש חניה סמוכה לשעתיים חינם.
          </Question>
          <Question q="מה קורה אם לא אהבתי את הפרק הראשון?">
            ניפרד בחיוך :) חשוב לנו לוודא שאנחנו עובדים רק עם מי שהתחבר לתהליך ולתוצרים,
            אנחנו כאן לטווח ארוך עם הלקוחות שלנו.
          </Question>
          <Question q="כמה זמן זה ידרוש ממני בכל חודש?">
            תלוי לגמרי בכם. ברגע שהתחלנו תהליך, המימוש תלוי בזמינות האולפן ובזמינות שלכם.
            זה יכול להיות בין שעתיים לארבע שעות בחודש.
          </Question>
          <Question q="מה אם אין לי אורחים?">
            יש כמה דרכים לפתור את זה, וזה בעיקר תלוי באופן שבו אתם ניגשים לזה ובאיך אתם מתקשרים
            את זה לאורחים פוטנציאליים. יש לנו גם קהילה משלנו שאפשר לעשות בה חיבורים רלוונטיים
            ולמצוא אנשים לארח. נוכל לדבר על זה בפגישת האסטרטגיה אחרי פרק ההיכרות.
          </Question>
          <Question q="הפודקאסט הוא שלי או שלכם?">
            שלכם. במאה אחוז. הערוץ, השם, הקבצים הגולמיים והזכויות: הכל רשום עליכם ונשאר אצלכם
            גם אם נפסיק לעבוד יחד. אנחנו השותף שמפיק, לא הבעלים. אתם בונים נכס שלכם, לא תלות בנו.
          </Question>
          <Question q="האם זה מתאים גם לעסק קטן / עצמאי?">
            השאלה הנכונה היא לא גודל העסק אלא האסטרטגיה והחיבור שלכם לפורמט של פודקאסט. אם
            האסטרטגיה טובה ומתאימה ויהיה לכם חיבור לפורמט, זה בהחלט מתאים. גם את זה נוכל לוודא
            בפגישת האסטרטגיה, ואפשר גם להשאיר פרטים כדי לדבר טלפונית ולבחון את זה יחד.
          </Question>
          <Question q="האם זה מתאים אם יש לי כבר אולפן בבית/במשרד?">
            כן לגמרי, אנחנו יכולים לעבוד גם מרחוק ללא צילומים ולתת מעטפת מלאה של עריכות גם אם
            כבר יש לכם אולפן משלכם.
          </Question>
        </div>
      </div>
    </section>
  );
}

// ---------- the page ----------

// The order until one is published from the editor. The first form comes after three
// recommendations, and the rest of them right after it.
const DEFAULT_SECTIONS = [
  { id: "hero", Section: Hero },
  { id: "social-proof", Section: SocialProof },
  { id: "mini-lead-1", Section: MiniLeadStripe },
  { id: "social-proof-more", Section: SocialProofMore },
  { id: "problem", Section: Problem },
  { id: "solution", Section: Solution },
  { id: "inline-lead-1", Section: InlineLeadForm },
  { id: "who-its-for", Section: WhoItsFor },
  { id: "how-it-works", Section: HowItWorks },
  { id: "services", Section: Services },
  { id: "studio-booking", Section: StudioBookingLead },
  { id: "results", Section: Results },
  { id: "guest-strip", Section: GuestStrip },
  { id: "guarantee", Section: Guarantee },
  { id: "mini-lead-2", Section: MiniLeadStripe },
  { id: "faq", Section: Questions },
  { id: "final-cta", Section: FinalCTA },
];

// The published order may be older than a section of ours: that one goes after the section it
// follows in the list above.
function inPublishedOrder(published) {
  const known = (id) => DEFAULT_SECTIONS.some((one) => one.id === id);
  const ids = [...new Set((published || []).filter(known))];
  if (!ids.length) return DEFAULT_SECTIONS;
  DEFAULT_SECTIONS.forEach(({ id }, i) => {
    if (ids.includes(id)) return;
    ids.splice(i ? ids.indexOf(DEFAULT_SECTIONS[i - 1].id) + 1 : 0, 0, id);
  });
  return ids.map((id) => DEFAULT_SECTIONS.find((one) => one.id === id));
}

// Moving a section by dragging it, in the editor.
function useSectionDrag(ids, admin) {
  const dragged = React.useRef(null);
  const unmark = (name) =>
    document.querySelectorAll(`.${name}`).forEach((el) => el.classList.remove(name));
  if (!admin.draggingSections) return () => ({});
  return (id) => ({
    draggable: true,
    onDragStart: (e) => {
      dragged.current = id;
      e.dataTransfer.effectAllowed = "move";
      e.currentTarget.classList.add("section-dragging");
    },
    onDragEnd: () => {
      unmark("section-dragging");
      unmark("section-drop-target");
      dragged.current = null;
    },
    onDragOver: (e) => {
      if (!dragged.current || dragged.current === id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      unmark("section-drop-target");
      e.currentTarget.classList.add("section-drop-target");
    },
    onDragLeave: (e) => e.currentTarget.classList.remove("section-drop-target"),
    onDrop: (e) => {
      e.preventDefault();
      e.currentTarget.classList.remove("section-drop-target");
      const [from, to] = [ids.indexOf(dragged.current), ids.indexOf(id)];
      if (from < 0 || from === to) return;
      const next = ids.filter((one) => one !== dragged.current);
      next.splice(to, 0, dragged.current);
      admin.updateSectionOrder(next);
    },
  });
}

// One section's change does not draw the others again.
const SectionBody = React.memo(function SectionBody({ Section, onCTAClick, form, admin }) {
  return <Section onCTAClick={onCTAClick} form={form} admin={admin} />;
});

function SectionFrame({ id, Section, hidden, drag, onCTAClick, form, admin }) {
  return (
    <div data-section-id={id} className={hidden ? "section-hidden-admin" : undefined} {...drag}>
      {admin.draggingSections &&
        <button
          type="button"
          className="section-hide-toggle"
          onClick={(e) => { e.stopPropagation(); admin.toggleSectionHidden(id); }}
          title={hidden ? "החזרה לתצוגה" : "הסתרה מהאתר"}>
          {hidden ? "👁 הצג" : "🚫 הסתר"}
        </button>}
      {hidden && <div className="section-hidden-badge">מוסתר באתר הלייב</div>}
      <SectionBody Section={Section} onCTAClick={onCTAClick} form={form} admin={admin} />
    </div>
  );
}

function BoldVariation({ onCTAClick, form, admin }) {
  const sections = React.useMemo(() => inPublishedOrder(admin.sectionOrder), [admin.sectionOrder]);
  const drag = useSectionDrag(sections.map((one) => one.id), admin);
  const hidden = new Set(admin.hiddenSections || []);
  // A visitor sees only what is not hidden. The editor sees all of it, marked, to bring it back.
  const shown = admin.unlocked ? sections : sections.filter((one) => !hidden.has(one.id));
  return (
    <React.Fragment>
      <TopNav onCTAClick={onCTAClick} />
      {shown.map(({ id, Section }) =>
        <SectionFrame
          key={id}
          id={id}
          Section={Section}
          hidden={hidden.has(id)}
          drag={drag(id)}
          onCTAClick={onCTAClick}
          form={form}
          admin={admin} />
      )}
      <Footer />
    </React.Fragment>
  );
}
