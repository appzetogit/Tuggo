export const rupees = (paise = 0) => `₹${(paise / 100).toLocaleString('en-IN')}`;
export const dateTime = (value) =>
  new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
