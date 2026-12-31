import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';

export interface GuideStep {
  title: string;
  text: string;
  /** What to point at. The first of these that is on the page wins. */
  find?: string[];
  /** It is in the menu, so on a small screen the menu has to be opened first. */
  menu?: boolean;
  /** The step is finished once one of these pages is open. */
  page?: string[];
  /** The step is finished once this is on the page. */
  open?: string;
  /** Said when there is nothing to point at. */
  missing?: string;
}

/** What a page is for, shown on the first visit. "admin#Users" is one part of a page. */
export interface PageGuide { title: string; text: string; steps?: GuideStep[]; }

/** "How do I ...?": one job, walked through press by press from wherever the person is. */
export interface Job { id: string; question: string; needs?: 'edit' | 'own' | 'admin'; steps: GuideStep[]; }

const WORKSPACE = ['notes', 'map', 'trash', 'settings'];
const toHome: GuideStep = { title: 'Go to Home', text: 'All your workspaces are there.', find: ['app-navbar a[aria-label=Home]', '.tabs a[href="/workspaces"]'], menu: true, page: ['home'] };
const toWorkspace: GuideStep[] = [
  { ...toHome, page: ['home', ...WORKSPACE] },
  { title: 'Open a workspace', text: 'Choose the one you want to work in.', find: ['[data-guide=workspaces] a'], page: WORKSPACE, missing: 'You have no workspace yet. Make one first with New workspace.' },
];
const toNote: GuideStep[] = [
  ...toWorkspace,
  { title: 'Open Notes', text: 'Every note in this workspace is there.', find: ['.tabs a:nth-child(2)', 'app-navbar a[aria-label=Notes]'], menu: true, page: ['notes'] },
  { title: 'Open a note', text: 'Choose any note from the list.', find: ['.list button.note'], open: 'app-markdown-editor', missing: 'There are no notes here yet. Write one first with New note.' },
];
const more: GuideStep = { title: 'Open more actions', text: 'Pin, history, sharing and downloads are in here.', find: ['[data-guide=more] > button'], open: '[data-guide=more] .pop' };
const toAdmin: GuideStep[] = [
  { ...toHome, text: 'The Admin page is in the menu there.', page: ['home', 'profile', 'admin'] },
  { title: 'Open Admin', text: 'Only administrators have this page.', find: ['app-navbar a.item[aria-label=Admin]'], menu: true, page: ['admin'] },
];

export const JOBS: Job[] = [
  { id: 'workspace', question: 'How do I make a workspace?', steps: [toHome, { title: 'Make the workspace', text: 'Press here, give it a name, then press Create workspace.', find: ['[data-guide=new-workspace]'] }] },
  { id: 'write', question: 'How do I write a note?', needs: 'edit', steps: [...toWorkspace, toNote[2], { title: 'Write the note', text: 'Press here, type a title, then write below it. It saves by itself.', find: ['[data-guide=new]'], missing: 'You can only read the notes in this workspace. Open one where you are an Owner or an Editor.' }] },
  { id: 'link', question: 'How do I link two notes?', needs: 'edit', steps: [...toNote, { title: 'Link another note', text: 'Press here and choose a note. Typing [[ in the text does the same.', find: ['[data-guide=link-note]'], missing: 'Choose Write above the note first. If you do not see Write, you can only read this note.' }] },
  { id: 'folder', question: 'How do I add a folder?', needs: 'edit', steps: [...toWorkspace, { title: 'Add the folder', text: 'Press here and give the folder a name. New notes go into the folder that is open.', find: ['[data-guide=new-folder]'], menu: true, missing: 'Show the full menu first, with the small arrow at its edge.' }] },
  { id: 'find', question: 'How do I find a note?', steps: [{ title: 'Search your notes', text: 'Press here and type any word from the title or the text.', find: ['[data-guide=search]'] }] },
  { id: 'invite', question: 'How do I share a workspace with someone?', needs: 'own', steps: [...toWorkspace, { title: 'Open Settings', text: 'People are managed there.', find: ['app-navbar a[aria-label="Workspace settings"]'], menu: true, page: ['settings'] }, { title: 'Invite them', text: 'Write their email, choose Viewer or Editor, then press Invite. They need an account first.', find: ['[data-guide=people] form'], missing: 'Only the owner can invite people. Open a workspace that you own.' }] },
  { id: 'share', question: 'How do I share one note with a link?', needs: 'own', steps: [...toNote, more, { title: 'Share a public link', text: 'Press here to make the link. Anyone who has it can read the note, without an account.', find: ['[data-guide=share]'], missing: 'Only the owner of a workspace can share its notes.' }] },
  { id: 'history', question: 'How do I get an older version back?', needs: 'edit', steps: [...toNote, more, { title: 'Open Version history', text: 'Choose a version to see what changed, then press Restore.', find: ['[data-guide=history]'] }] },
  { id: 'restore', question: 'How do I get a deleted note back?', needs: 'edit', steps: [...toWorkspace, { title: 'Open Trash', text: 'Deleted notes wait there for 30 days.', find: ['app-navbar a[aria-label=Trash]'], menu: true, page: ['trash'] }, { title: 'Bring it back', text: 'Press Restore next to the note.', find: ['[data-guide=restore]'], missing: 'The trash of this workspace has nothing you can bring back.' }] },
  { id: 'reported', question: 'How do I check a reported note?', needs: 'admin', steps: [...toAdmin, { title: 'Open Public notes', text: 'Reports are in this part.', find: ['[data-guide=tabs] button:nth-of-type(3)'], open: '[data-guide=which]' }, { title: 'Show reported notes', text: 'Read the reason, open the note, and press Stop sharing if it should not be public.', find: ['[data-guide=which] button:nth-of-type(2)'] }] },
  { id: 'suspend', question: 'How do I stop an account?', needs: 'admin', steps: [...toAdmin, { title: 'Open Users', text: 'Every account is in this part.', find: ['[data-guide=tabs] button:nth-of-type(2)'], open: '[data-guide=accounts]' }, { title: 'Find the person', text: 'Search by name or email, then press Suspend in their row. You can reactivate them later.', find: ['[data-guide=accounts]'] }] },
];

export const PAGES: Record<string, PageGuide> = {
  home: {
    title: 'This is your home',
    text: 'Your last note, what you wrote this week and all your workspaces are here.',
    steps: [
      { title: 'Workspaces', text: 'A workspace is like a notebook. Keep one for each subject, project or team.', find: ['[data-guide=workspaces]', '[data-guide=new-workspace]'] },
      { title: 'Search', text: 'Looks through the titles and text of every note you can open. Ctrl K opens it from any page.', find: ['[data-guide=search]'] },
      { title: 'Need help?', text: 'Press this on any page. It answers “How do I…?” and shows you where to press.', find: ['[data-guide=help]'] },
    ],
  },
  notes: {
    title: 'This is where you write',
    text: 'Pick a note from the list to open it. Everything saves by itself a moment after you stop typing.',
    steps: [
      { title: 'New note', text: 'Makes a note in the folder you have open and puts you in its title.', find: ['[data-guide=new]'] },
      { title: 'Folders', text: 'Group notes by topic. A folder can hold other folders.', find: ['[data-guide=folders]'] },
      { title: 'Links', text: 'Type [[ in a note to link another note. This button shows every note that links back here.', find: ['[data-guide=links]'] },
      { title: 'More actions', text: 'Pin a note, get an older version back, share it or download it.', find: ['[data-guide=more] > button'] },
      { title: 'Save status', text: 'Synced means the server has everything. Offline means your edits wait safely in this browser.', find: ['[data-guide=sync]'] },
    ],
  },
  map: {
    title: 'A map of your notes',
    text: 'Each dot is a note and each line is a link between two notes. Select a dot to open its note.',
    steps: [{ title: 'Look around', text: 'Drag to move, and use these buttons or the mouse wheel to zoom.', find: ['[data-guide=zoom]'] }],
  },
  trash: { title: 'Deleted notes wait here', text: 'You can bring a note back for 30 days. After that it is deleted for good.' },
  settings: {
    title: 'Everything about this workspace',
    text: 'Its name, who can open it, its tags, and archiving or deleting it.',
    steps: [{ title: 'People', text: 'An Editor can change notes. A Viewer can only read them. The person needs an account first.', find: ['[data-guide=people]'] }],
  },
  profile: { title: 'Your account', text: 'Change your name, your password, and light or dark colours.' },
  admin: {
    title: 'The whole platform',
    text: 'Totals, every account, public notes and a record of what happened.',
    steps: [{ title: 'Four parts', text: 'Each part explains itself the first time you open it.', find: ['[data-guide=tabs]'] }],
  },
  'admin#Users': { title: 'Every account', text: 'Search for a person, and suspend an account that should not be used. It can be reactivated later.' },
  'admin#Public notes': { title: 'Notes anyone can read', text: 'Reported shows only the notes a reader complained about. Stop sharing turns the public link off.' },
  'admin#Audit log': { title: 'What happened', text: 'Sign-ins and important changes, newest first, with who did them.' },
};

interface Memory { seen: string[]; off?: boolean; startHidden?: boolean; linked?: boolean; }

/** Remembers, per account in this browser, which guides were shown, and starts the ones people ask for. */
@Injectable({ providedIn: 'root' })
export class GuideService {
  private readonly auth = inject(AuthService);
  private readonly memory = signal<Memory>({ seen: [] });
  /** The id of a job, or "page" for the page that is open. */
  readonly asked = signal<string | null>(null);
  readonly startHidden = computed(() => !!this.memory().startHidden);
  readonly linked = computed(() => !!this.memory().linked);
  readonly off = computed(() => !!this.memory().off);
  readonly anySeen = computed(() => this.off() || this.memory().seen.length > 0);

  constructor() {
    effect(() => {
      const id = this.auth.userId();
      untracked(() => this.memory.set(this.read(id)));
    });
  }

  isNew(page: string): boolean { return !this.memory().off && !this.memory().seen.includes(page); }
  seen(page: string): void { if (!this.memory().seen.includes(page)) this.change({ seen: [...this.memory().seen, page] }); }
  turnOff(): void { this.change({ off: true }); }
  again(): void { this.change({ seen: [], off: false, startHidden: false }); }
  hideStart(): void { this.change({ startHidden: true }); }
  markLinked(): void { if (!this.linked()) this.change({ linked: true }); }
  show(what: string): void { this.asked.set(what); }

  private change(part: Partial<Memory>): void {
    this.memory.update((m) => ({ ...m, ...part }));
    try { localStorage.setItem(`notesync.guides.${this.auth.userId()}`, JSON.stringify(this.memory())); } catch { /* storage is full: remembered for this visit */ }
  }

  private read(id: number | null): Memory {
    try {
      const saved = JSON.parse(localStorage.getItem(`notesync.guides.${id}`) ?? 'null') as Memory | null;
      return Array.isArray(saved?.seen) ? saved : { seen: [] };
    } catch { return { seen: [] }; }
  }
}
