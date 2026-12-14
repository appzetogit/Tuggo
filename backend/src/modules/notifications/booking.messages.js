// [user ke liye, owner ke liye]
export const BOOKING_MESSAGES = {
  requested: ['Payment received, waiting for the owner to respond', 'New booking request'],
  confirmed: ['Booking confirmed', 'Booking confirmed'],
  ongoing: ['Trip started', null],
  returned: ['Car returned. Please check the charges.', null],
  disputed: [null, 'The user disputed the charges'],
  completed: ['Trip completed', 'Trip completed. Earnings will be added to your ledger.'],
  cancelled: ['Booking cancelled', 'Booking cancelled'],
  rejected: ['The owner rejected the booking. Refunded to your wallet.', null],
  expired: ['Booking expired', null],
};
