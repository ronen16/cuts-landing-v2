// The lead form. It stands in five places of the page and all of them share useForm()'s state, so
// what a visitor typed or ticked in one is already there in the next.

function Field({ form, field, label, ...input }) {
  const id = React.useId();
  const error = form.touched[field] && form.errors[field];
  return (
    <div className={error ? "field field--error" : "field"}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        required
        value={form.values[field]}
        onBlur={() => form.blur(field)}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input} />
      {error && <span className="field__error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

// The link stands outside the label: iOS Safari hands a press on anything inside a label to its
// box.
function TermsCheckbox({ form }) {
  const id = React.useId();
  const error = form.touched.consent && form.errors.consent;
  return (
    <div className={error ? "terms terms--error" : "terms"}>
      <input
        id={id}
        type="checkbox"
        required
        checked={form.consent}
        onChange={(e) => form.setConsent(e.target.checked)}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-error` : undefined} />
      <p>
        <label htmlFor={id}>אני מאשר/ת שקראתי ואני מסכים/ה</label>{" "}
        <a href="terms.html" data-legal-open="terms">לתקנון האתר</a>
      </p>
      {error && <span className="field__error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

// Never required. Its words are the studio site's own, and they are stored with the lead as they
// stand here, so the editor cannot change them.
function OffersCheckbox({ form }) {
  return (
    <label className="offers" data-fixed-text>
      <input
        name="offers"
        type="checkbox"
        checked={form.offers}
        onChange={(e) => form.setOffers(e.target.checked)} />
      <span>{OFFERS_CONSENT}</span>
    </label>
  );
}

function PrivacyNotice() {
  const policy = <a href="privacy.html" data-legal-open="privacy">מדיניות הפרטיות</a>;
  return (
    <small className="privacy-notice" data-fixed-text>
      הפרטים נשמרים ב-CUTS כדי לחזור אליכם. אין חובה חוקית למסור אותם, אבל בלעדיהם לא נוכל לחזור.
      אפשר לבקש לעיין בהם, לתקן או למחוק. בשליחה אתם מסכימים ל{policy}, ושם כתוב גם מי מקבל אותם.
    </small>
  );
}

function LeadForm({ form, button, note }) {
  const box = React.useRef(null);
  const pressed = React.useRef(false);

  // A press that sent nothing goes to the first field that stopped it, in the form it was on.
  React.useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    const first = box.current && box.current.querySelector("[aria-invalid]");
    if (first) first.focus();
  }, [form.errors]);

  const send = (e) => {
    pressed.current = true;
    form.submit(e);
  };
  return (
    <form className="form" ref={box} onSubmit={send} noValidate>
      <Field
        form={form}
        field="name"
        label="שם מלא"
        name="fullName"
        type="text"
        autoComplete="name"
        onChange={(e) => form.setField("name", e.target.value)} />
      <Field
        form={form}
        field="phone"
        label="טלפון"
        name="phone"
        type="tel"
        autoComplete="tel"
        dir="ltr"
        onChange={(e) => form.setField("phone", phoneDigits(e.target.value))} />
      <TermsCheckbox form={form} />
      <OffersCheckbox form={form} />
      <button type="submit" className="btn btn-primary" {...tapHandlers(send)}>{button}</button>
      {note && <p className="form__note">{note}</p>}
      <PrivacyNotice />
    </form>
  );
}

// The frame every form stands in: its words beside it, and the answer in its place once it is sent.
function LeadBox({ form, button, note, thanks, children }) {
  return (
    <div className="lead">
      <div className="lead__words">{children}</div>
      {form.submitted
        ? <p className="lead__thanks" role="status">{thanks}</p>
        : <LeadForm form={form} button={button} note={note} />}
    </div>
  );
}

// ---------- the five places ----------

function MiniLeadStripe({ form }) {
  return (
    <section className="part">
      <div className="wrap">
        <LeadBox form={form} button="שליחה" thanks="תודה! נחזור אליכם בהקדם לתאם מועד.">
          <p className="kicker">שיחת אבחון · ללא עלות</p>
          <h2 className="title title--small">רוצים לראות אם זה מתאים לכם? השאירו פרטים.</h2>
        </LeadBox>
      </div>
    </section>
  );
}

function InlineLeadForm({ form }) {
  return (
    <section className="part">
      <div className="wrap">
        <LeadBox
          form={form}
          button="אני רוצה שיחות מכירה יותר קלות"
          note="אין שיחת מכירה לוחצת · נחזור אליכם בהקדם לתאם מועד"
          thanks="קיבלנו! נחזור אליכם בהקדם לתאם מועד.">
          <p className="kicker">שיחת אבחון · ללא עלות</p>
          <h2 className="title">מוכנים לבנות פודקאסט שמייצר לכם לקוחות?</h2>
          <p className="text">
            השאירו פרטים ונחזור אליכם בהקדם לתאם מועד לשיחת אבחון ללא עלות. בלי שיחת מכירה לוחצת,
            ובלי התחייבות.
          </p>
          <ul className="plain-list">
            <li>נצלול לעסק שלכם ולקהל היעד.</li>
            <li>נבדוק אם פודקאסט מתאים לכם.</li>
            <li>נראה לכם דוגמאות אמיתיות.</li>
          </ul>
        </LeadBox>
      </div>
    </section>
  );
}

function StudioBookingLead({ form }) {
  return (
    <section className="part">
      <div className="wrap">
        <LeadBox
          form={form}
          button="קביעת שיחת אבחון"
          note="ללא ספאם · ללא שיחות מכירה לוחצות"
          thanks="קיבלנו את הפרטים שלכם. נחזור אליכם בהקדם לתאם מועד לשיחת אבחון של 30 דקות.">
          <p className="kicker">זמינים השבוע</p>
          <h2 className="title">בואו נראה איך הפודקאסט שלכם ייראה.</h2>
          <p className="text">
            שיחת אבחון קצרה, ללא עלות, שבה נכיר את העסק שלכם. נבדוק התאמה לפודקאסט, ונראה לכם
            דוגמאות אמיתיות מהאולפן.
          </p>
        </LeadBox>
      </div>
    </section>
  );
}

function FinalCTA({ form }) {
  return (
    <section id="cta" className="part">
      <div className="wrap">
        <LeadBox
          form={form}
          button="בואו נקבע שיחה"
          note="ללא התחייבות · 30 דקות · נחזור אליכם בהקדם"
          thanks="קיבלנו! נחזור אליכם בהקדם לתאם מועד. אין שיחת מכירה לוחצת, רק שיחת אבחון אמיתית.">
          <h2 className="title">עד כאן קראתם, הגיע הזמן להתחיל.</h2>
          <p className="text">
            השאירו פרטים ונחזור אליכם בהקדם לתאם מועד לשיחה קצרה, נבין אם פודקאסט מתאים לכם,
            ואם כן, נצא לדרך.
          </p>
          <ul className="plain-list">
            <li>מבינים את העסק שלכם ואת קהל היעד.</li>
            <li>בודקים אם פודקאסט מתאים לעסק שלכם.</li>
            <li>מראים לכם תוצאות של לקוחות אמיתיים.</li>
          </ul>
          <p className="kicker">מקומות מוגבלים החודש</p>
          <h3 className="subtitle">3 מקומות פנויים לפודקאסטים חדשים</h3>
          <p>
            האולפן עובד בתפוסה כמעט מלאה. כדי להמשיך לתת את השירות הטוב ביותר לכל לקוח, אנחנו
            פותחים מקום ללקוחות חדשים רק פעם בחודש.
          </p>
        </LeadBox>
      </div>
    </section>
  );
}
