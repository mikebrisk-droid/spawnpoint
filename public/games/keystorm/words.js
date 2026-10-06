/* Keystorm word bank (lowercase a–z only). Bucketed by length at load. */
(function (root) {
  "use strict";
  var WORDS = (
    "arc ash bit bus cab cog dew dim dot fog gas hex hub ion jet key lab log map net oak orb ore pod ray rig row run sky sun tin top web zap zen fly ice owl fox hum " +
    "bolt rain wind dust core volt grid node code byte port moon star dark iron fire glow haze heat hull jump kite lens lift mist neon peak pipe rush roar scan ship sign snow sync tide wave wire zone echo flux gale hail lava mesa ring rock ruin silo spin tank warp beam dome fuse halo jolt " +
    "storm cloud flash laser comet radar sonar pixel cable relay tower plaza metro siren alarm alert blaze ember spark surge pulse quake crash drone flare frost ghost glare gloom light lunar nexus night orbit power prism quark rapid rebel solar sound steam sweep swift torch vapor whirl dodge shard smoke viper fiber crane cargo " +
    "meteor shield cipher signal beacon rocket reboot vector matrix tunnel bridge harbor street engine socket kernel buffer packet static plasma photon cosmic sector hazard impact target system vortex zenith fusion glitch binary dynamo rescue anchor canyon falcon magnet nebula pylon " +
    "tempest cyclone monsoon lantern horizon network compile process station skyline highway gateway voltage current battery capsule mission thunder gravity eclipse barrage outpost reactor console crystal phantom rampart shelter torrent traffic warning whisper quantum neutron stellar booster cascade command " +
    "blizzard downpour overload firewall terminal keyboard blackout starship platform protocol shutdown asteroid darkness electron fortress frontier hologram magnetic midnight momentum password pressure rainfall receiver spectrum velocity wildfire database downtown airlock " +
    "lightning satellite hurricane supercell barometer rainstorm firestorm sandstorm overdrive telescope generator powerline emergency mainframe interface broadcast shockwave starlight windshear microchip algorithm transistor skyscraper atmosphere stormfront evacuation turbulence cloudburst wavelength floodlight thunderbolt electricity"
  ).split(" ");
  var GIANT = "thunderstorm electromagnet superconductor meteorologist thunderclouds precipitation transmission constellation interference magnetosphere countermeasure".split(" ");
  var REPAIR = "repair rebuild restore fortify patch reinforce".split(" ");
  var byLen = {};
  WORDS.forEach(function (w) {
    if (!/^[a-z]+$/.test(w)) return;
    (byLen[w.length] = byLen[w.length] || []).push(w);
  });
  root.KS_WORDS = { byLen: byLen, giant: GIANT, repair: REPAIR };
})(typeof window !== "undefined" ? window : globalThis);
