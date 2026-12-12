import {ObjectId} from 'mongodb';

export const checkString = (strVal, varName) => {
  if (strVal === undefined || strVal === null) throw `You must supply a ${varName}`;
  if (typeof strVal !== 'string') throw `${varName} must be a string`;
  strVal = strVal.trim();
  if (strVal.length === 0) throw `${varName} cannot be an empty string or just spaces`;
  return strVal;
};

export const checkId = (id, varName) => {
  id = checkString(id, varName);
  if (!ObjectId.isValid(id)) throw `${varName} is not a valid object ID`;
  return id;
};

export const checkUsername = (username) => {
  username = checkString(username, 'username');
  if (username.length < 3 || username.length > 20) {
    throw 'Username must be between 3 and 20 characters long';
  }
  if (!/^[A-Za-z0-9_]+$/.test(username)) {
    throw 'Username can only contain letters, numbers, and underscores';
  }
  return username;
};

export const checkPassword = (password, varName = 'password') => {
  if (password === undefined || password === null) throw `You must supply a ${varName}`;
  if (typeof password !== 'string') throw `${varName} must be a string`;
  if (password.length < 8) throw `${varName} must be at least 8 characters long`;
  if (new TextEncoder().encode(password).length > 72) throw `${varName} is too long (72 characters max, fewer with emoji or accented letters)`;
  if (/\s/.test(password)) throw `${varName} cannot contain spaces`;
  if (!/[A-Z]/.test(password)) throw `${varName} must contain at least one uppercase letter`;
  if (!/[0-9]/.test(password)) throw `${varName} must contain at least one number`;
  if (!/[^A-Za-z0-9]/.test(password)) throw `${varName} must contain at least one special character`;
  return password;
};
