// [user ke liye, owner ke liye]
export const BOOKING_MESSAGES = {
  requested: ['Payment ho gaya, owner ke jawab ka intezaar', 'Nayi booking request aayi hai'],
  confirmed: ['Booking confirm ho gayi', 'Booking confirm ho gayi'],
  ongoing: ['Trip shuru ho gayi', null],
  returned: ['Car return ho gayi, charges check karein', null],
  disputed: [null, 'User ne charges par dispute kiya hai'],
  completed: ['Trip complete ho gayi', 'Trip complete, kamai ledger me judegi'],
  cancelled: ['Booking cancel ho gayi', 'Booking cancel ho gayi'],
  rejected: ['Owner ne booking reject ki, refund wallet me', null],
  expired: ['Booking expire ho gayi', null],
};
