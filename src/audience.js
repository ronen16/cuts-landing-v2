// An ad for one profession opens the page with that profession's headline. The ad's link says which,
// as a word inside utm_content: "finance", or an ad name such as "26-finance-price". The same field is
// the ad's name on the lead, so the whole value stays as it came. Anything else keeps the usual headline.
// Inlined in <head> by the build: both the pre-painted hero and React read it.
(function () {
  var AUDIENCES = {
    lawyers: "עורכי דין",
    realestate: "נדל״ניסטים",
    finance: "אנשי פיננסים",
  };

  function audienceOf(search) {
    var content = new URLSearchParams(search).get("utm_content") || "";
    var words = content.toLowerCase().split(/[^a-z]+/);
    for (var i = 0; i < words.length; i++) {
      if (Object.prototype.hasOwnProperty.call(AUDIENCES, words[i])) return AUDIENCES[words[i]];
    }
    return null;
  }

  window.__cutsHeadlineOf = function (search) {
    var name = audienceOf(search);
    return name ? { greeting: "היי " + name + ",", accent: "זה אולפן הפודקאסט שלכם" } : null;
  };
  window.__cutsAudienceHeadline = window.__cutsHeadlineOf(window.location.search);
})();
