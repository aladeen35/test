/* App wording: in the app, data is saved "on your device", not "in your browser". */
const DEVICE = [[/في متصفحك/g, "على جهازك"], [/متصفحك/g, "جهازك"], [/في المتصفح/g, "على الجهاز"], [/in your browser/gi, "on your device"], [/your browser's/gi, "your device's"], [/browser storage/gi, "device storage"]];
const swap = (o) => Object.keys(o).forEach((k) => {
  if (typeof o[k] === "string") DEVICE.forEach(([re, to]) => (o[k] = o[k].replace(re, to)));
  else if (o[k] && typeof o[k] === "object") swap(o[k]);
});
if (window.I18N) swap(window.I18N);
