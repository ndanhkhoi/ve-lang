/** On phones the game only runs once it is on the home screen: there it gets the whole screen and stays sideways. */

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type System = 'ios' | 'android';

let waiting: InstallPrompt | null = null;
let redraw = () => {};

/** Must run at once: Chrome offers the install prompt only once, early. */
export function captureInstallPrompt(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    waiting = event as InstallPrompt;
    redraw();
  });
  addEventListener('appinstalled', () => {
    waiting = null;
    redraw();
  });
}

function platform(): System | 'in-app' | 'other' {
  const agent = navigator.userAgent;
  if (/FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\/|Messenger|TikTok|MicroMessenger/i.test(agent)) return 'in-app';
  if (/iPhone|iPad|iPod/i.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(agent) ? 'android' : 'other';
}

const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Phones and tablets in a browser tab have to install first; computers play in the tab. `?gate` shows the page anywhere. */
export function mustInstall(): boolean {
  if (location.search.includes('gate')) return true;
  if (installed() || navigator.webdriver) return false;
  return matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0 && platform() !== 'other';
}

const STEPS: Record<System | 'in-app', string[]> = {
  'in-app': ['Bấm nút menu (ba chấm) ở góc màn hình.', 'Chọn “Mở bằng trình duyệt”: Safari hoặc Chrome.'],
  ios: ['Bấm nút Chia sẻ (ô vuông có mũi tên lên).', 'Kéo xuống, chọn “Thêm vào MH chính”.', 'Bấm “Thêm”, rồi mở Về Làng từ màn hình chính.'],
  android: ['Bấm nút menu của trình duyệt (ba chấm hoặc ba gạch).', 'Chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”.', 'Mở Về Làng từ màn hình chính.'],
};

/** Shown instead of the game; nothing of the 3D village is loaded behind it. */
export function showInstallGate(): void {
  const $ = (id: string) => document.querySelector<HTMLElement>(id)!;
  const here = platform();
  let system: System = here === 'ios' ? 'ios' : 'android';
  $('#ui').hidden = $('#view').hidden = true;
  $('#install').hidden = false;
  redraw = () => {
    const inApp = here === 'in-app';
    $('#install-lead').textContent = inApp ? 'Trình duyệt bên trong ứng dụng này không cài được game.' : 'Thêm vào màn hình chính để chơi toàn màn hình, mượt hơn và không cần mạng.';
    $('#install-now').hidden = !waiting;
    $('#install-tabs').replaceChildren(...(inApp ? [] : (['ios', 'android'] as const).map((id) => {
      const tab = document.createElement('button');
      tab.className = 'tab';
      tab.textContent = id === 'ios' ? 'iPhone, iPad' : 'Android';
      tab.setAttribute('aria-pressed', String(id === system));
      tab.addEventListener('click', () => { system = id; redraw(); });
      return tab;
    })));
    $('#install-steps').replaceChildren(...STEPS[inApp ? 'in-app' : system].map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  };
  $('#install-now').addEventListener('click', async () => {
    await waiting?.prompt();
    waiting = null;
    redraw();
  });
  redraw();
}
