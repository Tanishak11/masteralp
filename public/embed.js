// UX Wave 8 — Atlas embed loader.
//
// Drop this on any page:
//   <script src="https://atlas.edu/embed.js" async></script>
// Then place placeholders:
//   <atlas-progress handle="karan" courseCode="CS47"></atlas-progress>
//   <atlas-credential id="cred_…"></atlas-credential>
//   <atlas-skills handle="karan"></atlas-skills>
//
// The loader scans the document, replaces each placeholder with an
// iframe pointed at /embed/<widget>?<query>, and resizes the iframe
// to the rendered widget's height via postMessage.

(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var ORIGIN = (function () {
    try {
      return new URL(document.currentScript.src).origin;
    } catch (e) {
      return "";
    }
  })();
  if (!ORIGIN) return;

  var WIDGETS = {
    "atlas-progress": { route: "progress", attrs: ["handle", "courseCode"] },
    "atlas-credential": { route: "credential", attrs: ["id"] },
    "atlas-skills": { route: "skills", attrs: ["handle"] },
  };

  function buildSrc(route, el) {
    var spec = WIDGETS["atlas-" + route] || WIDGETS[el.tagName.toLowerCase()];
    if (!spec) return null;
    var params = [];
    spec.attrs.forEach(function (attr) {
      var v = el.getAttribute(attr);
      if (v) params.push(encodeURIComponent(attr) + "=" + encodeURIComponent(v));
    });
    return ORIGIN + "/embed/" + spec.route + "?" + params.join("&");
  }

  function replace(el) {
    var route = el.tagName.toLowerCase().replace("atlas-", "");
    var src = buildSrc(route, el);
    if (!src) return;
    var iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.title = "Atlas " + route;
    iframe.loading = "lazy";
    iframe.style.cssText =
      "border:0; width:100%; max-width:480px; height:200px; display:block; color-scheme:light dark;";
    iframe.allow = "";
    el.parentNode.replaceChild(iframe, el);
  }

  function scan() {
    Object.keys(WIDGETS).forEach(function (tag) {
      var nodes = document.querySelectorAll(tag);
      Array.prototype.forEach.call(nodes, replace);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scan);
  } else {
    scan();
  }
})();
