export const deviceState = {
  devices: [],
  deviceCollections: [],
};

// Records only. The surrounding transaction owns history, refresh and saving.
export const deviceStore = {
  get(id) { return deviceState.devices.find(item => item.id === id); },
  add(...items) { deviceState.devices.push(...items); },
  replace(items) { deviceState.devices = items; },
  remove(id) {
    const index = deviceState.devices.findIndex(item => item.id === id);
    return index < 0 ? null : deviceState.devices.splice(index, 1)[0];
  },
  removeMany(ids) { deviceState.devices = deviceState.devices.filter(item => !ids.has(item.id)); },
};
