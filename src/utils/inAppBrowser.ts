export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string;
  isIos: boolean;
}

export function detectInAppBrowser(): InAppBrowserInfo {
  if (typeof navigator === 'undefined') {
    return {isInApp: false, appName: '', isIos: false};
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);

  if (/\bLine\//i.test(ua)) {
    return {isInApp: true, appName: 'LINE', isIos};
  }
  if (/MicroMessenger/i.test(ua)) {
    return {isInApp: true, appName: 'WeChat 微信', isIos};
  }
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) {
    return {isInApp: true, appName: 'Facebook / Messenger', isIos};
  }
  if (/Instagram/i.test(ua)) {
    return {isInApp: true, appName: 'Instagram', isIos};
  }
  if (/Threads/i.test(ua)) {
    return {isInApp: true, appName: 'Threads', isIos};
  }
  if (/Twitter|X\//i.test(ua)) {
    return {isInApp: true, appName: 'X / Twitter', isIos};
  }

  return {isInApp: false, appName: '', isIos};
}

export async function copyCurrentPageUrl(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const url = window.location.href;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fallback to execCommand below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
