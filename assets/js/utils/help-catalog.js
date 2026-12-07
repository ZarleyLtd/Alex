/**
 * Contextual-help copy for Alex (components/contextual-help.js).
 * Pages are keyed by body[data-page]; topics by data-help. Copy describes the feature, never a
 * particular club, player, match or score. Every new control gets a data-help key and an entry here.
 */
window.AlexHelpCatalog = {
  pages: {
    home: {
      title: 'Home',
      body: 'With a club open, this is the club\'s front page: its picture, notes and competitions. Without one, it is the start page, where you open your club or connect.'
    },
    'master-clubs': {
      title: 'Clubs',
      body: 'Only the main admin sees this page. Each card is one club, with its usage against its limits. Set up a club, change its limits or picture, invite its first club admin, or delete it.'
    }
  },
  topics: {
    /* ---------- chrome ---------- */
    'chrome.hatTip': {
      title: 'Alex tips his hat',
      body: 'A cartoon of Alex "Hurricane" Higgins, who the app is named for. Tap it to see him tip his hat again.'
    },
    'chrome.brand': {
      title: 'Home',
      body: 'Goes to the Home page of the club you have open, or to the start page when no club is open.'
    },
    'chrome.account': {
      title: 'Your account',
      body: 'Shows Connect when you are not signed in. Once connected it shows your nickname: tap it to switch clubs, join another club with an invite code, change your password or sign out.'
    },
    'chrome.menu': {
      title: 'Menu',
      body: 'Opens the list of pages. Admin pages appear in it only for accounts that can use them.'
    },
    'chrome.navHome': {
      title: 'Home',
      body: 'The club\'s front page: its picture, notes and competitions.'
    },
    'chrome.navClubs': {
      title: 'Clubs',
      body: 'The main admin\'s list of every club, with their limits. Only the main admin sees it.'
    },
    'chrome.otherClub': {
      title: 'Open another club',
      body: 'Goes to the start page, where you can type another club\'s ID or pick one of your clubs.'
    },
    'chrome.credit': {
      title: 'Created by',
      body: 'Who made this app. Tap the logo to replay its animation.'
    },
    'chrome.backToTop': {
      title: 'Back to top',
      body: 'Scrolls back to the top of the page.'
    },
    'sheet.confirm': {
      title: 'Confirm',
      body: 'Choose the button that says what you want. Cancel, Escape or tapping outside leaves everything as it was.'
    },

    /* ---------- account dialogs ---------- */
    'account.handle': {
      title: 'Nickname',
      body: 'The name you sign in with: 3 to 20 letters or digits, no spaces. Others in your club can see it.'
    },
    'account.password': {
      title: 'Password',
      body: 'At least 8 characters. Nobody else can see it, not even an admin.'
    },
    'account.registerLink': {
      title: 'Register',
      body: 'Make a new account with the one-time invite code your club admin gave you.'
    },
    'account.resetLink': {
      title: 'Forgot password',
      body: 'Opens the reset form. Ask your club admin for a one-time reset code first.'
    },
    'account.inviteCode': {
      title: 'Invite code',
      body: 'The one-time code from a club admin (or the main admin). Once you type it, the form says which club, player or role it is for.'
    },
    'account.resetCode': {
      title: 'Reset code',
      body: 'A one-time code from your club admin that lets you choose a new password. It only works with your own nickname.'
    },

    /* ---------- landing ---------- */
    'landing.clubId': {
      title: 'Club ID',
      body: 'The short name in your club\'s link, after ?club=. Lowercase letters, digits and hyphens.'
    },
    'landing.open': {
      title: 'Open',
      body: 'Opens the club with the ID you typed.'
    },
    'landing.reopen': {
      title: 'Reopen',
      body: 'Opens the last club you visited on this device.'
    },
    'landing.yourClubs': {
      title: 'Your clubs',
      body: 'The clubs your account belongs to, with your player and role in each. Tap one to open it.'
    },
    'landing.manageClubs': {
      title: 'Manage clubs',
      body: 'The main admin\'s page for setting up clubs and their limits.'
    },
    'landing.register': {
      title: 'Register',
      body: 'Make an account with the invite code your club admin gave you. It links you to your player in that club.'
    },

    /* ---------- club home ---------- */
    'home.hero': {
      title: 'Club picture',
      body: 'The club\'s name and venue over its picture. The main admin chooses the picture when setting up the club.'
    },
    'home.competitions': {
      title: 'Competitions',
      body: 'The club\'s competitions that are not archived, current ones first. Each card shows the format, the game, how many frames or racks a match is, and how many matches have been played.'
    },

    /* ---------- master clubs ---------- */
    'clubs.new': {
      title: 'New club',
      body: 'Set up a club: its ID, name, limits, default game and picture. Afterwards you can make an invite code for its first club admin.'
    },
    'clubs.list': {
      title: 'Clubs',
      body: 'One card per club. Usage turns red when a club reaches a limit; it then can\'t add more until you raise the limit or it archives competitions or makes players inactive.'
    },
    'clubs.open': {
      title: 'Open',
      body: 'Opens the club\'s Home page.'
    },
    'clubs.edit': {
      title: 'Edit',
      body: 'Change the club\'s name, venue, contact, default game, limits, status or picture. The club ID can\'t change.'
    },
    'clubs.invite': {
      title: 'Invite club admin',
      body: 'Makes a one-time invite code that makes whoever registers with it a club admin of this club. Club admins can then invite players, approvers and other club admins themselves.'
    },
    'clubs.delete': {
      title: 'Delete',
      body: 'Deletes the club and everything in it. You type the club ID to confirm. It can\'t be undone.'
    },
    'clubs.clubId': {
      title: 'Club ID',
      body: 'Goes in the club\'s link (?club=…). 2 to 30 lowercase letters, digits or hyphens. It can\'t be changed later.'
    },
    'clubs.name': {
      title: 'Name',
      body: 'The club\'s full name, shown on its Home page and in the tab title.'
    },
    'clubs.shortName': {
      title: 'Short name',
      body: 'A shorter name for the header, beside the Alex wordmark. Leave it blank to use the full name.'
    },
    'clubs.venue': {
      title: 'Venue',
      body: 'Where the club plays. Shown under the name on its Home page.'
    },
    'clubs.contact': {
      title: 'Contact',
      body: 'How to reach the club, shown on its Home page. Club admins can change it too.'
    },
    'clubs.defaultGame': {
      title: 'Default game',
      body: 'Snooker or a pool game. New competitions start with it; each competition can still choose its own. Pool competitions count racks instead of frames.'
    },
    'clubs.status': {
      title: 'Status',
      body: 'Active clubs are open to everyone with the link. A suspended club\'s pages are closed to everyone except the main admin; nothing is deleted.'
    },
    'clubs.maxCompetitions': {
      title: 'Competition limit',
      body: 'How many competitions the club can have that are not archived. 0 means no limit.'
    },
    'clubs.maxPlayers': {
      title: 'Player limit',
      body: 'How many active players the club can have. 0 means no limit.'
    },
    'clubs.hero': {
      title: 'Hero picture',
      body: 'The picture at the top of the club\'s Home page. Pick one of these, or upload a photo instead.'
    },
    'clubs.heroUpload': {
      title: 'Upload a photo',
      body: 'Choose a photo for the club\'s Home page. It is shrunk to about 100 KB before upload and is shown instead of the picture chosen above.'
    },
    'clubs.heroRemove': {
      title: 'Remove photo',
      body: 'Stops using the uploaded photo, so the club shows the picture chosen above. Takes effect when you save.'
    },
    'clubs.inviteCode': {
      title: 'Invite code',
      body: 'Send this code and the club link to the new club admin. It works once and expires after the date shown.'
    },
    'clubs.deleteConfirm': {
      title: 'Confirm delete',
      body: 'Type the club ID exactly as shown. This is a guard against deleting the wrong club.'
    }
  }
};
