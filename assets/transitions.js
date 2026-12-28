export function createEmergencyTransitions() {
  let previous = new Set();
  const pending = new Set();
  return {
    update(emergencyIds, visibleIds, refresh = false) {
      const current = new Set(emergencyIds);
      const visible = new Set(visibleIds);
      const entered = [...current].some(id => !previous.has(id));
      const resolved = [...previous].filter(id => visible.has(id) && !current.has(id));
      let released = false;
      for (const id of pending) {
        if (!visible.has(id) || current.has(id)) pending.delete(id);
        else if (refresh) {
          pending.delete(id);
          released = true;
        }
      }
      resolved.forEach(id => pending.add(id));
      previous = current;
      return {
        pinned: new Set([...current, ...pending]),
        resolved,
        animate: released && !entered
      };
    }
  };
}
