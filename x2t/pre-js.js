// Prepended to the generated x2t.js (--pre-js).

// x2t is a command-line program: it is called through main1(), as many times
// as needed, and never on load.
Module.noInitialRun = true;
Module.noExitRuntime = true;

// The ICU data file is embedded in the wasm under /icu (see build.sh).
Module.preRun = [].concat(Module.preRun || [], function () {
  ENV.ICU_DATA = '/icu';
});
