// Import your MongoDB collections and bcrypt/bcryptjs here.
// Implement the TWO data functions required by the specification.

export const createUser = async (
  firstName,
  lastName,
  username,
  password,
  favoriteEventType,
  displayPreferences,
  accountRole
) => {
  // code here
};

export const authenticateUser = async (username, password) => {
  // code here
};
