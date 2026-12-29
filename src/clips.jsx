// The page's videos: customers who recommend the studio (tall, Vimeo) and episodes filmed in it
// (wide, YouTube). Each one is a picture until it is pressed, and then a player opens in its place.

const TESTIMONIAL_VIDEOS = [
  { name: "תמיר מנדבוסקי", role: "מייסד · סטודיו תמיר", vimeoId: "1108140265" },
  { name: "עומר מיראן", role: "יזם · נדל\"ן ופיננסים", vimeoId: "1108139977" },
  { name: "מור פאר", role: "מאמנת עסקית", vimeoId: "1108139897" },
  { name: "שגיא גורניק", role: "מנכ\"ל · קבוצת גורניק", vimeoId: "1190079907" },
  { name: "רם יצחק שדה", role: "יועץ אסטרטגי לעסקים", vimeoId: "1190079851" },
  { name: "עופר ברקן", role: "מייסד · ברקן דיגיטל", vimeoId: "1190079801" },
  { name: "רון לנדסמן", role: "סמנכ\"ל שיווק", vimeoId: "1190079774" },
  { name: "בן לביא", role: "יזם · לביא טכנולוגיות", vimeoId: "1108139530" },
];
const PODCAST_VIDEOS = [
  "L-RHzPEthCM", "MpOyFwCPAII", "bXAmsbiZwIg", "7MeWJkQZcqU",
  "V-kwXkPtP0k", "ZdbeRPiUJFo", "yS0Zlpwmr3M", "csBIrDweyuU",
].map((youtubeId) => ({ title: "", youtubeId }));

// What the editor's lists open with until something is published (admin.jsx).
window.__cutsTestimonialVideos = TESTIMONIAL_VIDEOS;
window.__cutsPodcastVideos = PODCAST_VIDEOS;

// How many recommendations stand before the first form. The rest stand right under it.
const CLIPS_BEFORE_FORM = 3;
const PHONE_CANVAS_PX = 600;

// ---------- which videos, and in what order ----------

function inSavedOrder(videos, idKey, order) {
  if (!Array.isArray(order) || !order.length) return videos;
  const place = ({ [idKey]: id }) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...videos].sort((a, b) => place(a) - place(b));
}

// A list published from the editor replaces the one above. Before there was one, only an order was
// saved.
function shownVideos(defaults, idKey, { items, order, hidden }) {
  const off = new Set(hidden || []);
  const videos = Array.isArray(items) ? items : inSavedOrder(defaults, idKey, order);
  return videos.filter((video) => video && video[idKey] && !off.has(video[idKey]));
}

function shownTestimonials({ videoItems, videoOrder, hiddenVideos }) {
  return shownVideos(TESTIMONIAL_VIDEOS, "vimeoId",
    { items: videoItems, order: videoOrder, hidden: hiddenVideos });
}

function shownEpisodes({ podcastItems, podcastOrder, hiddenPodcasts }) {
  return shownVideos(PODCAST_VIDEOS, "youtubeId",
    { items: podcastItems, order: podcastOrder, hidden: hiddenPodcasts });
}

// ---------- pictures and playing ----------

// True from the moment the element comes within `margin` of the screen.
function useNear(margin) {
  const box = React.useRef(null);
  const [near, setNear] = React.useState(typeof IntersectionObserver === "undefined");
  React.useEffect(() => {
    if (near || !box.current) return;
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((entry) => entry.isIntersecting)) setNear(true);
    }, { rootMargin: `${margin} 0px` });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [near, margin]);
  return [box, near];
}

const THUMB_TRIES = 4;
const THUMB_PAUSE_MS = 400;
const THUMBS_AT_ONCE = 3;

async function vimeoThumb(id) {
  const about = `https://vimeo.com/api/oembed.json?url=https://vimeo.com/${id}&width=640`;
  for (let attempt = 1; attempt <= THUMB_TRIES; attempt += 1) {
    try {
      const answer = await fetch(about);
      const src = answer.ok && (await answer.json()).thumbnail_url;
      if (src) return src;
    } catch (_) {
      // Offline or turned away: the next try answers for it.
    }
    await new Promise((next) => setTimeout(next, THUMB_PAUSE_MS * attempt));
  }
  return null;
}

// Vimeo turns away a burst of requests, so they go out a few at a time, and each picture is shown
// as it comes: a slow one does not hold the rest.
function useVimeoThumbs(ids, wanted) {
  const [thumbs, setThumbs] = React.useState({});
  const list = ids.join(",");
  React.useEffect(() => {
    if (!wanted) return;
    const waiting = list.split(",").filter(Boolean);
    let over = false;
    const next = async () => {
      while (!over && waiting.length) {
        const id = waiting.shift();
        const src = await vimeoThumb(id);
        if (src && !over) setThumbs((prev) => ({ ...prev, [id]: src }));
      }
    };
    for (let i = 0; i < THUMBS_AT_ONCE; i += 1) next();
    return () => { over = true; };
  }, [list, wanted]);
  return thumbs;
}

// One video plays at a time on the whole page: a list that opens one closes the last that played.
let closePlaying = null;
function usePlaying() {
  const [playing, setPlaying] = React.useState(null);
  const play = (at) => {
    if (closePlaying && closePlaying !== setPlaying) closePlaying(null);
    closePlaying = setPlaying;
    // A phone starts a video by itself only when it is silent.
    const canvas = document.querySelector(".site-canvas");
    setPlaying({ at, muted: canvas && canvas.clientWidth <= PHONE_CANVAS_PX ? 1 : 0 });
  };
  return [playing, play];
}

function Player({ src, title, allow }) {
  const frame = React.useRef(null);
  React.useEffect(() => {
    frame.current.closest("li").scrollIntoView({ behavior: "instant", block: "nearest" });
    frame.current.focus({ preventScroll: true });
  }, []);
  return <iframe ref={frame} src={src} title={title} allow={allow} allowFullScreen />;
}

function PlayButton({ label, onPlay }) {
  return (
    <button
      type="button"
      className="play"
      aria-label={label}
      onClick={onPlay}
      {...tapHandlers(onPlay)} />
  );
}

// ---------- recommendations ----------

function vimeoPlayer(id, muted) {
  const asked = `autoplay=1&muted=${muted}&playsinline=1&title=0&byline=0&portrait=0&dnt=1`;
  return `https://player.vimeo.com/video/${id}?${asked}`;
}

function Clip({ video, thumb, playing, onPlay }) {
  const label = `צפייה בהמלצה של ${video.name}`;
  return (
    <li className={playing ? "clip clip--open" : "clip"}>
      <div className="clip__pic">
        {thumb && <img src={thumb} alt="" />}
        {playing
          ? <Player
              src={vimeoPlayer(video.vimeoId, playing.muted)}
              title={label}
              allow="autoplay; fullscreen; picture-in-picture" />
          : <PlayButton label={label} onPlay={onPlay} />}
      </div>
      <div className="clip__who">
        <p className="clip__name">{video.name}</p>
        {video.role && <p className="clip__role">{video.role}</p>}
      </div>
    </li>
  );
}

function Clips({ videos, className, label }) {
  const [box, near] = useNear("600px");
  const thumbs = useVimeoThumbs(videos.map((video) => video.vimeoId), near);
  const [playing, play] = usePlaying();
  return (
    <ul className={`clips ${className}`} ref={box} aria-label={label}>
      {videos.map((video, i) =>
        <Clip
          key={i}
          video={video}
          thumb={thumbs[video.vimeoId]}
          playing={playing && playing.at === i ? playing : null}
          onPlay={() => play(i)} />
      )}
    </ul>
  );
}

function SocialProof({ admin }) {
  return (
    <section className="part">
      <div className="wrap proof">
        <h2 className="title">
          <span>לפני שאתם ממשיכים לקרוא</span>
          <span>זה מה שהלקוחות שלנו מספרים.</span>
        </h2>
        <Clips
          videos={shownTestimonials(admin).slice(0, CLIPS_BEFORE_FORM)}
          className="clips--first"
          label="לקוחות מספרים" />
      </div>
    </section>
  );
}

function SocialProofMore({ admin }) {
  const videos = shownTestimonials(admin).slice(CLIPS_BEFORE_FORM);
  if (!videos.length) return null;
  return (
    <section className="part">
      <div className="wrap">
        <Clips videos={videos} className="clips--rest" label="עוד לקוחות מספרים" />
      </div>
    </section>
  );
}

// ---------- episodes ----------

// For a video with no large picture YouTube answers with a gray one of 120 px instead of an error.
const YOUTUBE_NO_PICTURE_PX = 120;

const YOUTUBE_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";

function youtubePlayer(id, muted) {
  const asked = `autoplay=1&mute=${muted}&playsinline=1&rel=0`;
  return `https://www.youtube-nocookie.com/embed/${id}?${asked}`;
}

function EpisodePicture({ id }) {
  const [size, setSize] = React.useState("maxresdefault");
  const smaller = () => setSize("hqdefault");
  return (
    <img
      src={`https://img.youtube.com/vi/${id}/${size}.jpg`}
      alt=""
      loading="lazy"
      onLoad={(e) => { if (e.currentTarget.naturalWidth <= YOUTUBE_NO_PICTURE_PX) smaller(); }}
      onError={smaller} />
  );
}

function Episode({ video, number, playing, onPlay }) {
  const label = `צפייה בפרק ${video.title || number}`;
  return (
    <li className={playing ? "episode episode--open" : "episode"}>
      <div className="episode__pic">
        <EpisodePicture id={video.youtubeId} />
        {playing
          ? <Player
              src={youtubePlayer(video.youtubeId, playing.muted)}
              title={label}
              allow={YOUTUBE_ALLOW} />
          : <PlayButton label={label} onPlay={onPlay} />}
      </div>
      {video.title && <p className="episode__title">{video.title}</p>}
    </li>
  );
}

function Results({ admin }) {
  const [playing, play] = usePlaying();
  return (
    <section id="results" className="part">
      <div className="wrap">
        <h2 className="title">ככה נראים הפודקאסטים שלנו.</h2>
        <ul className="episodes">
          {shownEpisodes(admin).map((video, i) =>
            <Episode
              key={i}
              video={video}
              number={i + 1}
              playing={playing && playing.at === i ? playing : null}
              onPlay={() => play(i)} />
          )}
        </ul>
        <ClientLogos admin={admin} />
      </div>
    </section>
  );
}

// Logos added in the editor. The page has none of its own, so the row is drawn only once there are
// some.
window.__cutsClientLogos = [];

function ClientLogos({ admin }) {
  const off = new Set(admin.hiddenLogos || []);
  const logos = (admin.logoItems || []).filter((logo) => logo && logo.src && !off.has(logo.src));
  if (!logos.length) return null;
  return (
    <ul className="client-logos">
      {logos.map((logo) => <li key={logo.src}><img src={logo.src} alt="" loading="lazy" /></li>)}
    </ul>
  );
}
