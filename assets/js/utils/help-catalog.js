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
    standings: {
      title: 'Standings',
      body: 'The league tables of the competition chosen at the top, one per group. Your own row is highlighted when you are connected as a player. For a ladder: the ladder itself (with Challenge beside the players you may challenge), the position chart, its prizes and days at the top.'
    },
    fixtures: {
      title: 'Fixtures',
      body: 'Every match in the competition chosen at the top, round by round. Tap the v (or a name in the draw) to post a result: players post their own, approvers and club admins enter or change any. On the losers side of a double elimination, a code in brackets after a name is the winners side match that player came from. Club admins add and edit fixtures on Manage fixtures. For a ladder: the open challenges, with their play-by dates.'
    },
    results: {
      title: 'Results',
      body: 'The played matches of the competition chosen at the top, newest first. Results still waiting for approval are marked.'
    },
    competitions: {
      title: 'Competitions',
      body: 'For club admins. Start leagues and knockouts, choose who plays, make the fixtures, and archive competitions that are over. Each competition opens in tabs: General, Players and Fixtures (a ladder has no Fixtures tab: its settings are in General and its starting order in Players). Competitions that are not archived count against the club\'s limit.'
    },
    players: {
      title: 'Players',
      body: 'For club admins. The club\'s players: add them one at a time or several at once, rename them, or retire them. Active players count against the club\'s limit.'
    },
    'approvals': {
      title: 'Approvals',
      body: 'For approvers and club admins. Results players have posted wait here until someone approves them. Approve one as it is, or check it first: the photo, the breaks and the score, which you can correct.'
    },
    'top-breaks': {
      title: 'Top breaks',
      body: 'The highest breaks recorded with snooker results, across the whole club or in one competition.'
    },
    'handicaps': {
      title: 'Handicaps',
      body: 'Handicaps per game: a player can have one for snooker and different ones for each kind of pool. Pick the game to see each player\'s handicap now and the history, with the reason for each change. Club admins set handicaps here; competitions marked as handicapped show the one for their game beside the names.'
    },
    'player': {
      title: 'Player',
      body: 'One player in this club: the competitions they play in, with their record and place in each league, their matches still to play and played, their best breaks and their handicaps. Tap a name on Standings, Top breaks or Handicaps to get here.'
    },
    'fees': {
      title: 'Entry fees',
      body: 'For club admins: who has paid each competition\'s entry fee. Tick Paid to record a payment of the competition\'s fee today, or open Details for the amount, date, how it was paid, who paid and a note. Players who leave a competition keep their row while something is recorded for them. Set the fee itself on Competitions and the currency in Club settings.'
    },
    'not-found': {
      title: 'Page not found',
      body: 'This address isn\'t a page of the app, often because a link is old or mistyped. Go back to your club, or open a club.'
    },
    'rules': {
      title: 'Rules',
      body: 'The club\'s rules, written by its club admins in Club settings. Rules in sections open and close one by one; when the club replaced its rules and kept the old ones, Previous rules links to them.'
    },
    'club-settings': {
      title: 'Club settings',
      body: 'For club admins: the club\'s short name, venue, contact, default game, Home page notes and rules, how players post results, and the currency for entry fees. The name, limits, picture and status are the main admin\'s.'
    },
    'club-accounts': {
      title: 'Accounts',
      body: 'For club admins: who has an account in the club and their role, invite codes for players and helpers, password reset codes, and removing an account from the club.'
    },
    'master-clubs': {
      title: 'Clubs',
      body: 'Only the main admin sees this page. Each card is one club, with its usage against its limits. Set up a club, change its limits or picture, invite its first club admin, or delete it.'
    },
    feedback: {
      title: 'Reports',
      body: 'Bugs and ideas sent with the report button. You see your own and what has happened to them; the main admin sees every report, reads what was captured with it and sets its status.'
    },
    'master-accounts': {
      title: 'All accounts',
      body: 'Only the main admin sees this page. Every account in every club: make or remove main admins, disable an account, make a password reset code, add an account to a club, and invite another main admin.'
    }
  },
  topics: {

    /* ---------- phase 5 ---------- */
    'chrome.navBreaks': { title: 'Top breaks', body: 'The highest breaks in the club\'s snooker matches.' },
    'chrome.navHandicaps': { title: 'Handicaps', body: 'Each player\'s current handicap.' },
    'chrome.navRules': { title: 'Rules', body: 'The club\'s rules.' },
    'chrome.navApprovals': { title: 'Approvals', body: 'Approvers and club admins: results waiting for approval.' },
    'chrome.navAccounts': { title: 'Accounts', body: 'Club admins: accounts, roles and invite codes.' },
    'chrome.navSettings': { title: 'Settings', body: 'Club admins: the club\'s details, notes, rules and result settings.' },
    'home.pending': { title: 'Waiting for approval', body: 'Shown to approvers and club admins when players have posted results that still need approving.' },
    'approvals.list': { title: 'Waiting results', body: 'Each result posted by a player and not yet approved, oldest first, with when and by whom it was posted.' },
    'approvals.approve': { title: 'Approve', body: 'Accept the result as posted. It then counts in the tables.' },
    'approvals.open': { title: 'Check', body: 'Open the result to see the scorecard photo and breaks, correct the score (saving approves it) or clear it.' },
    'result.breaks': { title: 'Breaks', body: 'Breaks made in this match (snooker only). Each one is saved as soon as you add it, and appears on Top breaks.' },
    'result.breakPlayer': { title: 'Who made it', body: 'The player who made the break.' },
    'result.breakValue': { title: 'Break', body: 'The break\'s score, from 1 to 155.' },
    'result.breakAdd': { title: 'Add', body: 'Save this break to the match.' },
    'result.breakDelete': { title: 'Remove', body: 'Take this break off the match.' },
    'result.photo': { title: 'Scorecard photo', body: 'A photo of the signed scoresheet, for the approver to check. Only the two players, approvers and club admins can see it.' },
    'result.photoAdd': { title: 'Add photo', body: 'Take or choose a photo. It is shrunk to about 100 KB and saved straight away, replacing any photo already there.' },
    'result.photoRemove': { title: 'Remove photo', body: 'Delete the scorecard photo from this match.' },
    'result.photoView': { title: 'Photo', body: 'Tap to open the photo full size in a new tab.' },
    'breaks.comp': { title: 'Competition', body: 'Breaks across the whole club, or in one snooker competition.' },
    'breaks.withStages': { title: 'Include the knockout', body: 'Also list the breaks made in this league\'s knockout stage. It is greyed out while one group is picked, because the knockout has no groups.' },
    'breaks.min': { title: 'Smallest break', body: 'Each competition can list only breaks of at least a set size. Smaller breaks are still recorded with the result. Club admins set it for each competition on Competitions.' },
    'breaks.group': { title: 'Group', body: 'Show the breaks made in one group of this league, or in every group.' },
    'breaks.limit': { title: 'How many', body: 'How many of the highest breaks to list.' },
    'handicaps.add': { title: 'Set a handicap', body: 'Club admins: give a player a handicap for one game, from a date, with a reason if you like. Their earlier handicaps stay in the history.' },
    'handicaps.game': { title: 'Game', body: 'Which game\'s handicaps to show. Each game has its own handicaps; the club\'s main game comes first.' },
    'handicaps.history': { title: 'History', body: 'Every handicap set for this game, newest first: the change from the one before, the date it counts from, who set it and why.' },
    'handicaps.fGame': { title: 'Game', body: 'The game this handicap is for. Competitions of this game use it.' },
    'handicaps.reason': { title: 'Reason', body: 'Optional: why the handicap was set or changed, for example a win or a run of results. Everyone can read it in the history.' },
    'handicaps.edit': { title: 'Edit', body: 'Change or delete this handicap.' },
    'handicaps.player': { title: 'Player', body: 'Who the handicap is for.' },
    'handicaps.value': { title: 'Handicap', body: 'The points the player starts with, for example 14, or a negative number for a penalty.' },
    'handicaps.date': { title: 'From', body: 'The day the handicap starts to count. A later date replaces it from then on.' },
    'handicaps.delete': { title: 'Delete', body: 'Remove this handicap from the history. The player\'s previous one counts again.' },
    'comps.handicaps': { title: 'Handicapped', body: 'Show each player\'s current handicap beside their name in this competition\'s fixtures and draw.' },
    'comps.sitOuts': { title: 'Show who sits out', body: 'Leagues: under each week on Fixtures, list the players with no match that week. A group with an odd number of players has one each week. Untick to hide the line.' },
    'rules.edit': { title: 'Edit', body: 'Club admins: change the rules in Club settings.' },
    'settings.shortName': { title: 'Short name', body: 'A short form of the club\'s name for the header.' },
    'settings.defaultGame': { title: 'Default game', body: 'The game new competitions start with. Each competition can use any game.' },
    'settings.venue': { title: 'Venue', body: 'Where the club plays, shown under the club\'s name on Home.' },
    'settings.contact': { title: 'Contact', body: 'How to reach the club, shown on Home.' },
    'settings.notes': { title: 'Notes', body: 'News or information for the Home page.' },
    'settings.rules': { title: 'Rules', body: 'The club\'s rules, shown on the Rules page. A line starting with ## and a space starts a section (for example ## Fees); on the Rules page each section opens and closes on its own.' },
    'settings.keepPrevious': { title: 'Keep previous rules', body: 'When you save changed rules, keep the old ones as Previous rules, dated today, with a link from the Rules page. Only the last replaced rules are kept.' },
    'settings.removePrevious': { title: 'Remove previous rules', body: 'Delete the kept previous rules. The Rules page stops linking to them.' },
    'settings.currency': { title: 'Currency symbol', body: 'Shown with entry fees, for example €, £ or $. Up to 3 characters.' },
    'rules.toggle': { title: 'Open all', body: 'Open every section of the rules, or close them all again.' },
    'rules.section': { title: 'Section', body: 'Tap the heading to open or close it. Tapping the text of an open section closes it too.' },
    'rules.previous': { title: 'Previous rules', body: 'The rules the club used before the current ones, kept when they were replaced.' },
    'settings.playerResults': { title: 'Players post results', body: 'When on, a connected player can post the result of their own match; it waits for an approver. When off, only approvers and club admins enter results.' },
    'settings.window': { title: 'Hours to change', body: 'How long the two players can still change a result after it is first posted. After that, only approvers and club admins can.' },
    'settings.findTime': { title: 'Arranging matches', body: 'When ticked, the two players of a match can use Find a time (bottom left of the result dialog) to agree when to play: one offers hours, the other ticks one to agree it or several to send back, until a single time is picked. The agreed time becomes the match\'s date and time.' },
    'settings.openingHours': { title: 'Opening hours', body: 'When the club is open each day. Players can only offer match times in these hours, on the hour. Tick Closed for a day the club doesn\'t open.' },
    'settings.save': { title: 'Save settings', body: 'Save every change on this page.' },
    'accounts.members': { title: 'Members', body: 'Every account in the club, with its role and the player it plays as.' },
    'accounts.role': { title: 'Role', body: 'Player: posts their own results. Approver: enters and approves any result. Club admin: also runs the admin pages. Player-only needs the account linked to a player.' },
    'accounts.playsAs': { title: 'Plays as', body: 'The player this account is. Choose one to link them (you can link yourself here), or Not a player for a helper who doesn\'t play. Only players nobody else is linked to are offered.' },
    'accounts.linkMe': { title: 'Link yourself', body: 'Your account isn\'t one of the club\'s players yet. If you play, link yourself so your matches, results and handicap are yours.' },
    'accounts.reset': { title: 'Reset code', body: 'Make a code this person can use to set a new password (Forgot password? on Connect). Only the main admin can do this for a club admin.' },
    'accounts.remove': { title: 'Remove', body: 'Take the account out of the club. The account and its results stay.' },
    'accounts.invitePlayer': { title: 'Invite', body: 'Make a code for this player to register with. Their account is linked to them as a player. A new code cancels an older one.' },
    'accounts.revoke': { title: 'Cancel code', body: 'Stop this code from working.' },
    'accounts.code': { title: 'Code', body: 'The one-time code. Share sends it for you, with the link; it is shown only once.' },
    'accounts.share': { title: 'Share', body: 'Sends one message (for example by WhatsApp) with the link, the code and what to do. The link opens Register with the code filled in. Where the phone can\'t share, it copies the message for you to paste.' },
    'accounts.helperInvite': { title: 'Invite an approver or club admin', body: 'Make a code for someone to join as an approver or club admin, and optionally as one of the players.' },
    'accounts.helperRole': { title: 'Role', body: 'Approver: enters and approves results. Club admin: also runs competitions, players, accounts and settings.' },
    'accounts.helperPlayer': { title: 'Also plays as', body: 'Link the new account to a player who has no account yet, or to nobody.' },
    'accounts.helperLabel': { title: 'Who it is for', body: 'A note so you can tell codes apart in the Unused codes list.' },

    /* ---------- menu (club pages) ---------- */
    'chrome.navStandings': { title: 'Standings', body: 'The league tables.' },
    'chrome.navFixtures': { title: 'Fixtures', body: 'Every match, round by round, and where results are posted.' },
    'chrome.navResults': { title: 'Results', body: 'Played matches, newest first.' },
    'chrome.navCompetitions': { title: 'Competitions', body: 'Club admins: set up competitions, choose who plays and make the fixtures.' },
    'chrome.navPlayers': { title: 'Players', body: 'Club admins: the club\'s list of players.' },
    'chrome.navFees': { title: 'Entry fees', body: 'Club admins: who has paid each competition\'s entry fee.' },

    /* ---------- standings, fixtures, results ---------- */
    'standings.comp': { title: 'Competition', body: 'Choose which league or ladder to show. Knockouts have no table: see them on the Fixtures page.' },
    'standings.key': { title: 'How ties are split', body: 'Players level on points are split by frame difference, then by the results between the tied players. Players still level after that share a place, shown like 3=. A star marks a row that counts results still waiting for approval.' },
    'fixtures.comp': { title: 'Competition', body: 'Choose which competition\'s matches to show.' },
    'fixtures.group': { title: 'Group', body: 'Show one group\'s matches, or every group.' },
    'fixtures.show': { title: 'Show', body: 'All matches, only the ones still to play, or only the played ones.' },
    'results.group': { title: 'Group', body: 'Show one group\'s results, or every group.' },
    'results.mine': { title: 'My matches', body: 'Show only your own results. It appears when you are connected as a player in this competition.' },
    'fixtures.cameFrom': { title: 'Came from', body: 'On the losers side of a double elimination, the first time a player appears: the winners side match they lost, for example (L16-4).' },
    'fixtures.roundNav': { title: 'Rounds', body: 'On a phone the draw shows one round at a time. Swipe it, or use the arrows, to move to the round before or after.' },
    'fixtures.drawCheck': { title: 'Draw check', body: 'Shown when this draw doesn\'t add up: a match later matches wait on is missing (Add match puts it back), or it doesn\'t match the players ticked for it: someone ticked but in no match, someone placed in more than one match, or someone in a match who isn\'t ticked. Fix the matches here, or the players on Competitions.' },
    'fixtures.drawCheckDismiss': { title: 'Dismiss', body: 'Hide this notice. It comes back if the problems change.' },
    'fixtures.mine': { title: 'My matches', body: 'Show only your own matches. It appears when you are connected as a player in this competition.' },
    'fixtures.add': { title: 'Add fixture', body: 'Club admins: add a single league match by hand, for example a rearranged or extra match. Once you type the week, players with no match that week are listed first.' },
    'fixtures.addDraw': { title: 'Add match', body: 'Club admins: shown when the draw has an empty place, a match that later matches wait on but which doesn\'t exist (for example after it was deleted). Choose the place and the two sides; players ticked for the draw but in no match are listed first.' },
    'fixtures.dPlace': { title: 'Place in the draw', body: 'The empty places: matches that later matches wait on ("Winner of" or "Loser of") but which don\'t exist.' },
    'fixtures.dSide': { title: 'Side', body: 'The sides most likely to go in this place come first (and are filled in when there are just two): the winners of earlier matches that now go nowhere, a bye\'s player, losers for a losers-side place, or players in no match for a first-round place. Otherwise a player, a bye, or the winner or loser of another match. With a bye, the player goes straight into the match that waits on this one; a match whose loser is needed can\'t be a bye.' },
    'fixtures.result': { title: 'Result', body: 'Tap the v (or the score, once played) in the list, or either name in the draw, to enter or change the result. A player\'s result waits for an approver; an approver\'s or club admin\'s counts straight away.' },
    'fixtures.view': { title: 'Draw or list', body: 'Draw shows the knockout as a bracket, round by round from left to right. List shows the same matches as rows, with filters.' },
    'fixtures.addPlayoff': { title: 'Add playoff match', body: 'Club admins: add a match outside the main draw, such as a third-place match between the losing semi-finalists.' },
    'fixtures.pName': { title: 'Playoff name', body: 'What the match is called, such as Third place. It is shown as the heading of the match in the draw.' },
    'fixtures.pSide': { title: 'Side', body: 'A player, or the winner or loser of a match in the draw. A winner or loser is filled in when that match is played.' },
    'fixtures.editTap': { title: 'Edit fixture', body: 'Club admins: tap the v (or the score) to change the match\'s date, time or length, and in a league its week and players (only before it has a result), or to delete it (only while it has no result). Results are entered on the Fixtures page.' },
    'fixtures.editBye': { title: 'Bye', body: 'Club admins: tap to delete this bye. A bye has nothing else to change.' },
    'fixtures.deleteBye': { title: 'Delete bye', body: 'Removes the bye and takes its player out of the next-round place it gave them; that place waits for the winner of this match again. Add match puts a match back here.' },
    'fixtures.roundBestOf': { title: 'Best of for this round', body: 'Club admins: how many frames (or racks) this round\'s matches are played over. It is kept for the round, so fixtures generated again use it, and the round\'s unplayed matches change to it, except one you set on its own (in its edit dialog). A round set apart from the competition is highlighted; a match that differs from its round shows its own best of.' },
    'fixtures.swap': { title: 'Replace or swap', body: 'Club admins: tap a player\'s name to put someone else in their place, or swap them with a player in another match. In a draw, a player\'s places move together (a bye\'s next-round place too). Matches with a result can\'t change, and a side filled from another match\'s result isn\'t a name you can tap.' },
    'fixtures.swapPlace': { title: 'Swap a place', body: 'Club admins: in a draw, tap a place filled from another match (Winner of or Loser of) to swap it with another such place in the same round. Whoever is already in a place moves with it. Matches with a result can\'t change.' },
    'fixtures.swapPlaceWith': { title: 'Swap with a place in this round', body: 'The two places change over: each match then waits for the other\'s winner or loser. Any time the players were arranging with Find a time for these matches is stopped.' },
    'fixtures.swapFree': { title: 'Not in a match yet', body: 'Players who could take this place: in a draw, those ticked for it but in no match; in a league, those in this group with no match this week. The player you replace drops out of the match.' },
    'fixtures.swapWith': { title: 'Swap with', body: 'The two players change places: each goes into the other\'s match. Any time the players were arranging with Find a time for a changed match is stopped.' },
    'fixtures.edit': { title: 'Edit fixture', body: 'Club admins: change the date or length of the match, and in a league its week and players (only before it has a result).' },
    'fixtures.fGroup': { title: 'Group', body: 'The league group this match belongs to. The player lists show that group\'s players.' },
    'fixtures.fWeek': { title: 'Week', body: 'The week number the match is listed under.' },
    'fixtures.fPlayer': { title: 'Players', body: 'The two players in the match. A player with no match in a week simply sits that week out.' },
    'fixtures.sitOuts': { title: 'Not playing this week', body: 'Players in the group with no match this week (a group with an odd number of players has one each week). The competition\'s settings can turn this line off.' },
    'fixtures.fDate': { title: 'Date', body: 'When the match is to be played. Optional.' },
    'fixtures.fTime': { title: 'Time', body: 'The start time, on the hour, if there is one. Players who agree a time with Find a time set it here too.' },
    'fixtures.fBestOf': { title: 'Best of', body: 'How many frames (racks in pool) this match is over. It starts at the round\'s setting. A match with a result keeps its best of.' },
    'fixtures.delete': { title: 'Delete fixture', body: 'Removes this match. A match with a result can\'t be deleted: clear the result first. A knockout match can\'t go once a later match it feeds has been played.' },
    'results.comp': { title: 'Competition', body: 'Choose which competition\'s results to show.' },
    'result.score': { title: 'Score', body: 'Frames (racks in pool) won by each player. Tap the upright rack to add one and the upside-down rack to take one off. The total can\'t be more than the match is best of, and a knockout match needs a winner.' },
    'result.date': { title: 'Date played', body: 'The day the match was played. On a ladder the move counts from this day, so a late entry can change what came after it. You are warned first if it would change a prize already decided, or if a challenge made since could not have been made.' },
    'chrome.playerLink': { title: 'Player', body: 'Open this player\'s page: their competitions, matches, breaks and handicaps.' },
    'player.comps': { title: 'Competitions', body: 'The competitions this player is in that aren\'t archived, with their record and, in a league, their place in the group.' },
    'player.toPlay': { title: 'Still to play', body: 'This player\'s matches without a result, soonest first. Where you may enter the result, tap the v.' },
    'player.played': { title: 'Played', body: 'This player\'s results, newest first.' },
    'player.breaks': { title: 'Best breaks', body: 'This player\'s highest breaks across the club (from the club\'s smallest listed break up).' },
    'player.handicaps': { title: 'Handicaps', body: 'This player\'s handicap now for each game, and every change with its date and reason.' },
    'players.view': { title: 'View', body: 'Open this player\'s page: competitions, matches, breaks and handicaps.' },
    'notFound.club': { title: 'Back to your club', body: 'The Home page of the club this device last opened.' },
    'notFound.open': { title: 'Open a club', body: 'The start page: open a club by its ID, or one of your clubs.' },
    'result.audit': { title: 'Who entered it', body: 'Who posted this result and when, and who approved it and when. A result posted by a player shows Awaiting approval until an approver accepts it.' },
    'result.approve': { title: 'Approve', body: 'Approvers: accept the posted result as it is, so it counts in the tables.' },
    'result.findTime': { title: 'Find a time', body: 'Arrange when to play this match with your opponent. Offer the hours you could play, share the link, and take turns ticking times until one of you ticks a single time: that becomes the match\'s date and time. Shows only while the match has no result.' },
    'findTime.grid': { title: 'Your times', body: 'Tap an hour once for free (green), again for maybe (orange), a third time to clear. Drag along a day to fill several hours. Striped hours are when the club is closed, or already past.' },
    'findTime.hours': { title: 'Hours', body: 'The grid opens on the latest hours. Drag the hour numbers left or right to see earlier or later times.' },
    'findTime.choose': { title: 'Choosing', body: 'Tick one of the offered times to agree it, or several (fewer than were offered) to send them back to narrow down. Only times still in the list can be ticked.' },
    'findTime.suggest': { title: 'Suggest other times', body: 'None of the times suit you: offer your own instead. Your opponent then chooses from those.' },
    'findTime.change': { title: 'Change my times', body: 'Until your opponent answers, the times you sent stay changeable: tap them as before, then send again. Dimmed times are ones you were offered but didn\'t keep; tap one to keep it after all. With nothing changed, the button shares the same times again.' },
    'findTime.calendar': { title: 'Add to calendar', body: 'Puts the match in your phone\'s calendar at the club, for as long as the match should take (snooker: 30 minutes a frame plus 30; pool: 10 minutes a rack plus 15). On an iPhone it opens the Add to Calendar sheet; on Android it opens Google Calendar. If the time changes later, add it again and delete the old entry.' },
    'findTime.otherCalendar': { title: 'Other calendar', body: 'For when the button picked the wrong calendar: Google Calendar on an iPhone or computer, or a calendar file for other calendar apps on Android.' },
    'findTime.share': { title: 'Share', body: 'Send this message and link to your opponent (WhatsApp, or copy it). The link opens Find a time for this match; they need to connect first.' },
    'fixtures.findTurn': { title: 'Arranging a time', body: 'You and your opponent are arranging this match\'s time with Find a time. Open the result dialog (tap the v) to see the times, and take your turn when it says so.' },
    'fixtures.findCancel': { title: 'Stop arranging', body: 'Drops the times the players have offered so far. The match keeps any date it has, and the players can start again.' },
    'result.clear': { title: 'Clear result', body: 'Removes the score, with the match\'s breaks and scorecard photo, so the match is unplayed again. A knockout result can\'t be cleared once the next match it feeds has been played.' },

    /* ---------- competitions ---------- */
    'comps.new': { title: 'New competition', body: 'Start a league, knockout or double-elimination competition. It counts against the club\'s competition limit.' },
    'comps.usage': { title: 'Competitions in use', body: 'How many competitions are not archived, against the limit the main admin set for the club.' },
    'comps.showArchived': { title: 'Show archived', body: 'Also list competitions that have been archived, so one can be brought back.' },
    'comps.manage': { title: 'Manage', body: 'Edit the competition, its groups and players, and make its fixtures.' },
    'comps.restore': { title: 'Bring back', body: 'Un-archive the competition. It counts against the limit again, so there must be room.' },
    'comps.back': { title: 'All competitions', body: 'Back to the list of competitions.' },
    'comps.tabs': { title: 'Tabs', body: 'A competition is managed in three tabs: General, Players and Fixtures. The tab you are on stays in the address, so reloading or sharing the link opens it again.' },
    'comps.tabGeneral': { title: 'General', body: 'The competition\'s format, game, match length, scoring, dates and notes, and for a league its knockout stage.' },
    'comps.tabPlayers': { title: 'Players', body: 'Who plays: groups and players for a league, or who is in the draw with optional seeds for a knockout. Players in it are listed first. Press Save (top right) to keep changes; they stay while you switch tabs.' },
    'comps.tabFixtures': { title: 'Fixtures', body: 'Make the fixtures from the saved players, make them again, or delete them all. Below, every match by round: tap a match\'s v to change or delete it, and add a fixture (league) or a playoff match (draw).' },
    'comps.edit': { title: 'Edit', body: 'Rename the competition: the name becomes a box you can type in. Press Save (or Enter) to keep it. Everything else is changed on the General tab.' },
    'comps.saveAll': { title: 'Save', body: 'Saves every change on the page at once: the name, the General tab and the Players tab. It lights up once something has changed. The Fixtures tab saves each change as you make it.' },
    'comps.renameCancel': { title: 'Cancel', body: 'Keeps the old name (Escape does the same).' },
    'comps.archive': { title: 'Archive', body: 'Put a finished competition away. Its results are kept, it leaves the club\'s pages, and it stops counting against the limit.' },
    'comps.delete': { title: 'Delete', body: 'Deletes the competition, once it is empty: delete its fixtures and take its players out first. To keep its results, archive it instead.' },
    'comps.name': { title: 'Name', body: 'What the competition is called on every page.' },
    'comps.type': { title: 'Format', body: 'League: everyone in a group plays everyone. Knockout: lose once and you are out. Double elimination: you are out after two losses. Ladder: one list of players; each challenges players a few places above, and a win moves them up.' },
    'comps.ladderRange': { title: 'Challenge up to', body: 'How many places above themselves a player can challenge. Nobody can challenge below.' },
    'comps.ladderPlayDays': { title: 'Play within', body: 'Days from the challenge to play it. After that it shows as overdue, and a club admin awards it to either player or calls it off.' },
    'comps.ladderMaxOpen': { title: 'Open challenges per player', body: 'How many challenges a player can have open at once, made and received together. 1 keeps the ladder moving.' },
    'comps.ladderMove': { title: 'When the challenger wins', body: 'Jumps above: the challenger takes the beaten player\'s place and everyone in between moves down one. Swap places: only the two players change places. If the challenger loses, nobody moves.' },
    'comps.ladderProtect': { title: 'Protected after defending', body: 'After a player beats a challenger, nobody can challenge them for this many days. 0 turns it off.' },
    'comps.ladderAgain': { title: 'Same two players again after', body: 'Days before the same two players can play each other again, whoever challenges. 0 turns it off.' },
    'comps.ladderPrizeName': { title: 'Prize name', body: 'What the prize is called, for example Top at Christmas. Whoever is at the top at the end of its date wins it.' },
    'comps.ladderPrizeDate': { title: 'Prize date', body: 'The day the prize is decided: whoever is at the top at the end of it.' },
    'comps.ladderPrizeRemove': { title: 'Remove', body: 'Takes this prize date off. Takes effect when you save.' },
    'comps.ladderPrizeAdd': { title: 'Add prize date', body: 'Adds a "top of the ladder on this date" prize, for example New Year or the end of the season.' },
    'comps.ladderMostDays': { title: 'Most days at the top', body: 'A prize for whoever spends the most days at the top over the season. Standings counts the days as they go.' },
    'comps.ladderClimber': { title: 'Biggest climber', body: 'An award for the most places gained between where a player started and where they are now.' },
    'comps.ladderMostPlayed': { title: 'Most challenges played', body: 'An award for taking part: the most challenges played, made or received. Awarded walkovers don\'t count.' },
    'comps.ladderOrderMove': { title: 'Move up or down', body: 'Moves the player one place in the starting order. Press Save to keep it.' },
    'comps.ladderDraw': { title: 'Random draw', body: 'Shuffles the starting order. Press it again for another draw, and Save to keep it.' },
    'comps.ladderByHc': { title: 'By handicap', body: 'Puts the players in order of their handicap for this game, the lowest (the strongest player) at the top. Players with none go last.' },
    'comps.ladderRemove': { title: 'Take off', body: 'Takes the player off the ladder when you save. Players with challenges can\'t be taken off.' },
    'comps.ladderAdd': { title: 'Add', body: 'Puts the player on the ladder, at the bottom. Press Save to keep it.' },
    'comps.game': { title: 'Game', body: 'Snooker or a pool game. Any competition can use any game; pool counts racks instead of frames.' },
    'comps.bestOf': { title: 'Best of', body: 'How many frames (racks in pool) a match is over, an odd number. Single fixtures can be changed.' },
    'comps.moveUp': { title: 'Move up', body: 'Moves the competition up this list. The order here is the order on Home, Standings, Fixtures and the other lists. Current competitions always come before the rest, so each moves among its own kind.' },
    'comps.moveDown': { title: 'Move down', body: 'Moves the competition down this list. The order here is the order on Home, Standings, Fixtures and the other lists. Current competitions always come before the rest, so each moves among its own kind.' },
    'comps.pointsPerWin': { title: 'Points for a win', body: 'League points for winning a match.' },
    'comps.pointsPerFrame': { title: 'Points per frame won', body: 'League points for each frame (rack) won, win or lose. Use with or instead of points for a win.' },
    'comps.dates': { title: 'Dates', body: 'When the competition runs. Optional, and shown for information.' },
    'comps.current': { title: 'Current', body: 'Current competitions are shown first and are the ones pages open on.' },
    'comps.stageOf': { title: 'Knockout stage of', body: 'Link this knockout to the league it follows on from. It then shows under the league on Home, the league links to it on Standings and Fixtures, and Fixtures opens it once every league match is played. Choose None to unlink it.' },
    'comps.stages': { title: 'Knockout stage', body: 'Knockouts that follow on from this league. Each is a competition of its own, with its own players and draw, and counts against the competition limit.' },
    'comps.stageAdd': { title: 'Add knockout stage', body: 'Start a knockout linked to this league, with the league\'s game, match length and handicap setting filled in. Then tick its players and make the draw.' },
    'comps.stageParent': { title: 'League', body: 'The league this knockout is a stage of. Tap to manage the league.' },
    'comps.notes': { title: 'Notes', body: 'Anything players should know, such as the prize or how to pay.' },
    'comps.paymentMethods': { title: 'Payment methods', body: 'Other ways to pay this competition\'s entry fee, separated by commas (e.g. Revolut, Bank transfer). Entry fees then offers Cash, these in A to Z order, and Other. Cash and Other are always there, so you needn\'t type them.' },
    'comps.entryFee': { title: 'Entry fee', body: 'Optional. The fee for each player, in the club\'s currency. Track who has paid on the Entry fees page. Leave it blank for no fee.' },
    'comps.minTopBreak': { title: 'Smallest break to list', body: 'Snooker only. Top Breaks lists this competition\'s breaks of at least this size, for example 25. 0 lists every break. Breaks below it are still recorded with each result.' },
    'fees.comp': { title: 'Competition', body: 'The competition whose entry fees are shown.' },
    'fees.totals': { title: 'Totals', body: 'How many entrants have paid, and the amount collected out of the amount due (the fee times the number of entrants).' },
    'fees.unpaid': { title: 'Unpaid only', body: 'Show only the entrants who haven\'t paid yet.' },
    'fees.list': { title: 'Entrants', body: 'Every player in the competition, with what is recorded about their fee. "Left" marks a player no longer in the competition who has a payment or note recorded.' },
    'fees.paid': { title: 'Paid', body: 'Tick to record a payment of the competition\'s fee today. Untick to clear the payment (you are asked first).' },
    'fees.details': { title: 'Details', body: 'Record or change the amount, the date, how it was paid, who paid and a note.' },
    'fees.amount': { title: 'Amount', body: 'What was paid. It starts at the competition\'s fee.' },
    'fees.paidOn': { title: 'Date paid', body: 'The day the fee was paid. It starts at today.' },
    'fees.method': { title: 'How', body: 'How the fee was paid: Cash, the competition\'s own payment methods (set beside its entry fee), or Other. Optional.' },
    'fees.paidBy': { title: 'Paid by', body: 'Who paid, when it wasn\'t the player: another player, or someone else by name.' },
    'fees.note': { title: 'Note', body: 'Anything to remember, up to 300 characters. A note is kept even when the fee isn\'t paid.' },
    'comps.groupAdd': { title: 'Add group', body: 'Split the league into groups (divisions). Each group has its own fixtures and table.' },
    'comps.groupRename': { title: 'Rename', body: 'Change the group\'s name.' },
    'comps.groupDelete': { title: 'Delete group', body: 'Remove an empty group. Move its players to another group first.' },
    'comps.groupName': { title: 'Group name', body: 'Shown as the heading of the group\'s table, for example "Division 1".' },
    'comps.rosterTick': { title: 'Playing', body: 'Tick each player who plays in this competition, then save.' },
    'comps.rosterGroup': { title: 'Group', body: 'Which group the player is in, or Not playing. Save when done.' },
    'comps.seed': { title: 'Seed', body: 'Optional. Seed 1 is the top seed. Seeded players are kept apart in the draw and get any byes first.' },
    'comps.rosterSearch': { title: 'Find', body: 'Narrow the list to names containing what you type.' },
    'comps.generate': { title: 'Generate fixtures', body: 'Makes every match: a round robin for each league group, or the draw for a knockout.' },
    'comps.pasteFixtures': { title: 'Paste fixtures', body: 'Add many league fixtures at once by pasting lines from a spreadsheet or a list, for example a fixture list you already have.' },
    'comps.pasteLines': { title: 'Fixture lines', body: 'One match per line, separated by commas or tabs: week, player, opponent, then an optional date (such as 14/01/2027) and an optional group. Player names must match the club list.' },
    'master.search': { title: 'Search', body: 'Show only accounts whose nickname, club or player name contains this text.' },
    'master.list': { title: 'Accounts', body: 'Every account, with its clubs, role in each club and the player it plays as.' },
    'master.link': { title: 'Add to club', body: 'Add this account to a club with a role, and the player it plays as. If it is already in that club, this changes its role.' },
    'master.linkClub': { title: 'Club', body: 'The club to add the account to.' },
    'master.linkPlayer': { title: 'Plays as', body: 'The club player this account is. Only players without an account are listed. Needed for the Player role.' },
    'master.reset': { title: 'Reset code', body: 'Make a one-time code the person uses (Forgot password) to choose a new password. It works for 24 hours.' },
    'master.admin': { title: 'Main admin', body: 'Give or take away main admin rights: every club, plus the Clubs and All accounts pages. You cannot remove your own.' },
    'master.disable': { title: 'Disable', body: 'A disabled account is signed out everywhere and cannot connect. Its clubs and results are kept. Enable it again at any time.' },
    'master.inviteAdmin': { title: 'Invite a main admin', body: 'Make a one-time code that registers a new main admin, or makes an existing account one.' },
    'master.invites': { title: 'Unused codes', body: 'Main admin codes that have not been used yet. Cancel one to stop it working.' },
    'comps.regenerate': { title: 'Generate again', body: 'Replaces the fixtures with a fresh set. Only possible while no match has a result.' },
    'comps.doubleRoundRobin': { title: 'Each pair plays twice', body: 'Every pair of players meets twice instead of once.' },
    'comps.deleteFixtures': { title: 'Delete all fixtures', body: 'Removes every fixture so you can change the format or start again. Only possible while no match has a result.' },
    'fixtures.manage': { title: 'Manage', body: 'Club admins: opens this competition\'s Fixtures tab on the Competitions page, to add, change or delete its matches, or add a playoff match. Only club admins see this.' },

    /* ---------- players ---------- */
    'players.new': { title: 'Add player', body: 'Add one player to the club. Active players count against the club\'s player limit.' },
    'players.bulk': { title: 'Add several', body: 'Paste a list of names, one per line. Names already in the club are skipped.' },
    'players.bulkNames': { title: 'Names', body: 'One player per line.' },
    'players.usage': { title: 'Active players', body: 'How many players are active, against the limit the main admin set for the club. Retired players don\'t count.' },
    'players.search': { title: 'Find', body: 'Narrow the list to names containing what you type.' },
    'players.showRetired': { title: 'Show retired', body: 'Also list players who have been retired.' },
    'players.edit': { title: 'Edit', body: 'Rename the player, retire them or bring them back, or delete them.' },
    'players.name': { title: 'Name', body: 'As it appears in fixtures and tables.' },
    'players.isMe': { title: 'This is me', body: 'Tick when the player you are adding is you: your account is linked to them, so you can post your own results as that player.' },
    'players.active': { title: 'Active', body: 'Untick to retire the player: their results stay, but they aren\'t offered for new competitions and don\'t count against the limit.' },
    'players.delete': { title: 'Delete player', body: 'Only for a player with no matches, breaks or account, such as one added by mistake.' },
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
    'chrome.navAccountsAll': {
      title: 'All accounts',
      body: 'The main admin\'s list of every account in every club. Only the main admin sees it.'
    },
    'chrome.otherClub': {
      title: 'Open another club',
      body: 'The last item in the menu. Goes to the start page, where you can type another club\'s ID or pick one of your clubs. In the installed app, this is the way back to the start page.'
    },
    'chrome.credit': {
      title: 'Created by',
      body: 'Who made this app. Tap the logo to replay its animation.'
    },
    'chrome.feedback': {
      title: 'Report a bug or idea',
      body: 'Tells the app\'s maker about a problem or an idea. It notes the page you are on, takes a picture of the screen (an open dialog included) and opens a short form for you to describe it. Only some accounts see this button.'
    },
    'feedback.kind': {
      title: 'Bug or idea',
      body: 'Bug: something doesn\'t work as it should. Idea: something new or better you would like.'
    },
    'feedback.description': {
      title: 'Description',
      body: 'In your own words. For a bug, what you did, what happened and what you expected. For an idea, what you would like and why.'
    },
    'feedback.screenshot': {
      title: 'Screenshot',
      body: 'A picture of the screen as it was when you tapped the report button. Tap it to see it larger; untick to leave it out.'
    },
    'feedback.attach': {
      title: 'Attach a picture',
      body: 'Add your own pictures, such as a screenshot taken with your phone. Up to three pictures in all; each is shrunk to about 100 KB.'
    },
    'feedback.includeText': {
      title: 'Text on the page',
      body: 'Sends the text that was on the page and in any open dialog, so the report shows exactly what you saw.'
    },
    'feedback.includeFields': {
      title: 'What\'s filled in',
      body: 'Sends what was typed or chosen in the open dialog and the page\'s boxes and lists. Passwords are never sent.'
    },
    'feedback.details': {
      title: 'Details sent with it',
      body: 'What else goes with every report: the page, its address (with any codes removed), the open dialog, the app version and the device.'
    },
    'feedback.yourReports': { title: 'Your reports', body: 'Opens the Reports page: what you have sent and what has happened to each report.' },
    'chrome.navReports': { title: 'Reports', body: 'Bugs and ideas sent with the report button, and their status.' },
    'feedback.statusFilter': { title: 'Status', body: 'Show reports with one status, or all of them. The number is how many have that status.' },
    'feedback.list': { title: 'Reports', body: 'Newest first: Bug or Idea, its status, the first line of the description, where it was sent from and any note from the reviewer. Tap one to open it.' },
    'feedback.more': { title: 'Show older reports', body: 'Loads the next, older reports.' },
    'feedback.open': { title: 'Open', body: 'Shows the whole report: the description, the pictures, the page it was sent from and what was captured with it.' },
    'feedback.images': { title: 'Pictures', body: 'The screenshot and any attached pictures. Tap one to open it full size.' },
    'feedback.openPage': { title: 'Open this page', body: 'Goes to the page the report was sent from, with the same address.' },
    'feedback.captured': { title: 'What was captured', body: 'Everything sent with the report: the device and screen, open dialogs, what was filled in and the text on the page.' },
    'feedback.review': { title: 'Review', body: 'For the main admin: set where the report stands and leave a note the reporter can read.' },
    'feedback.status': { title: 'Status', body: 'New: not looked at yet. Planned: in a work plan. Done: fixed or built. Declined: not going to be done. Duplicate: the same as another report.' },
    'feedback.reviewNote': { title: 'Reply to the reporter', body: 'A short reply the reporter sees on their Reports page, such as what will change or why it won\'t be done. The review usually writes it; change it if you want different wording.' },
    'feedback.planRef': { title: 'Plan item or fix', body: 'Where the work for this report is: the plan file and item while it is planned, then the commit that fixed it. The review fills it in, so there is nothing to type here.' },
    'feedback.duplicateOf': { title: 'Duplicate of', body: 'The ID of the report this one repeats. Needed when the status is Duplicate.' },
    'feedback.edit': { title: 'Bug or Idea, and the description', body: 'Correct the description or switch the report between Bug and Idea, then tap Save. You can change your own report while it is still New; the main admin can change any report.' },
    'feedback.mark': { title: 'Draw on the picture', body: 'Tap a picture to draw on it: circle or underline what you mean, so it is clear which part of the screen the report is about. Undo takes back the last line, Clear all of them, Done keeps them.' },
    'feedback.markSent': { title: 'Yellow and red pens', body: 'Tap a pen to draw on this picture in that colour and show what the report is about. The marks go into the stored picture when you tap Save; Cancel leaves it as it was.' },
    'feedback.delete': { title: 'Delete this report', body: 'Deletes the report and its pictures. The main admin can delete any report; a reporter can delete their own while it is still New.' },
    'feedback.send': {
      title: 'Send report',
      body: 'Sends the report. It is kept with the app, and you hear back through its status.'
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
    'account.password2': {
      title: 'Password again',
      body: 'Type the same password a second time, to be sure there is no typing mistake.'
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
      body: 'A one-time code from your club admin that lets you choose a new password. It only works with your own nickname. The link your admin sends fills it in for you.'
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
    'home.stage': { title: 'Knockout stage', body: 'The knockout that follows on from this league. Tap to see its draw.' },
    'league.linked': { title: 'Linked competition', body: 'A league and its knockout stage link to each other. Tap to open the other one.' },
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
    'ladder.chart': { title: 'Ladder position', body: 'A player\'s place on the ladder over the season, by the dates matches were played, and a second player\'s to compare. Upright dashed lines are prize dates; the upright green line is today.' },
    'ladder.chartPlayer': { title: 'Player', body: 'Choose whose place the chart shows. It opens on you when you are on the ladder.' },
    'ladder.chartCompare': { title: 'Compare with', body: 'Choose a second player to show on the same chart, as the blue dashed line. Choose Compare with… again to take them off.' },
    'ladder.list': { title: 'The ladder', body: 'Everyone on the ladder, top first. A green band marks the players you can challenge. The labels show open challenges, protection after a defence, and days at the top.' },
    'ladder.challenge': { title: 'Challenge', body: 'Challenges this player. The match goes on Fixtures with a play-by date, and you get a message to send them, with a link to find a time.' },
    'ladder.why': { title: 'Why not now', body: 'Why you can\'t challenge this player at the moment, for example they have a challenge open or have just defended their place.' },
    'ladder.challengeFor': { title: 'Challenge for a player', body: 'For club admins: makes a challenge for a player who doesn\'t use the app. The same rules apply.' },
    'ladder.forChallenger': { title: 'Challenger', body: 'The player making the challenge.' },
    'ladder.forDefender': { title: 'Challenges', body: 'The players above the challenger within range. Those who can\'t be challenged now say why.' },
    'ladder.share': { title: 'Message', body: 'The challenge as a message for the other player, with a link where they can pick a time. Alex doesn\'t send it: share it, send it on WhatsApp, or copy it.' },
    'ladder.daysChip': { title: 'Days at the top', body: 'How many days this player has been at the top of the ladder this season.' },
    'ladder.openChip': { title: 'Open challenge', body: 'A challenge this player made or received and hasn\'t played yet, with its play-by date. Tap to see it on Fixtures.' },
    'ladder.protectedChip': { title: 'Protected', body: 'This player has just defended their place, so nobody can challenge them until after this date.' },
    'ladder.prizes': { title: 'Prizes', body: 'Each prize date with its winner once passed, or who would win if it ended today, and the most days at the top.' },
    'ladder.days': { title: 'Days at the top', body: 'How many days each player has been at the top this season. Each day goes to whoever was at the top at the end of it.' },
    'ladder.awards': { title: 'Other awards', body: 'The ladder\'s other awards, such as the biggest climber and the most challenges played.' },
    'ladder.rules': { title: 'How this ladder works', body: 'The ladder\'s rules in words, written from its settings.' },
    'ladder.playBy': { title: 'Play by', body: 'The last day to play this challenge. After it, the challenge is overdue.' },
    'ladder.overdue': { title: 'Overdue', body: 'The challenge wasn\'t played in time. A club admin awards it to either player or calls it off.' },
    'ladder.awarded': { title: 'Awarded', body: 'A club admin decided this overdue challenge: the winner got it as a walkover.' },
    'ladder.award': { title: 'Award', body: 'For club admins, once a challenge is overdue: gives it to this player as a walkover. The ladder moves as if they had won.' },
    'ladder.cancel': { title: 'Call off', body: 'For club admins: takes the challenge off. Nobody moves on the ladder.' },
    'ladder.withdraw': { title: 'Withdraw', body: 'Takes back your challenge before it is played. Nobody moves on the ladder.' },
    'clubs.deleteConfirm': {
      title: 'Confirm delete',
      body: 'Type the club ID exactly as shown. This is a guard against deleting the wrong club.'
    }
  }
};
