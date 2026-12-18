export const id = () => crypto.randomUUID().slice(0, 8);

export const age = (ms: number) => Date.now() - ms;

export const ago = (at: number) => {
  const sec = Math.max(0, Math.floor(age(at) / 1000));
  return sec < 60
    ? "Just now"
    : sec < 3600
      ? Math.floor(sec / 60) + "m ago"
      : sec < 86400
        ? Math.floor(sec / 3600) + "h ago"
        : Math.floor(sec / 86400) + "d ago";
};
