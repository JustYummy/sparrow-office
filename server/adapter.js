// SPDX-License-Identifier: AGPL-3.0-only
window.officeSession = location.hash.slice(1);
window.__TAURI__ = {
  core: {
    invoke: (cmd, args) => parent.officeInvoke(window.officeSession, cmd, args),
  },
  dialog: { message: async (message) => parent.officeMessage(message) },
  event: { listen: async () => () => {} },
};
window.windowControls = { mac: false };
