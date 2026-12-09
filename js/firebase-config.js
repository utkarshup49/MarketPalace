/* Firebase web config for Google sign-in and progress sync.
   This is Firebase's public web config: it is safe to commit (access is
   controlled by the Firestore security rules, not by hiding these values).
   Leave it as null to run the site without sign-in. */
window.MP = window.MP || {};
MP.FIREBASE = null;
/* Example:
MP.FIREBASE = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  appId: "1:123:web:abc"
};
*/
