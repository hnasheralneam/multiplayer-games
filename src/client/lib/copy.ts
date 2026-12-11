export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
    }
  }

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    // The fallback textarea must leave the DOM on every path; removing it
    // only on success leaked it whenever execCommand threw.
    if (textarea?.parentNode) textarea.parentNode.removeChild(textarea);
  }
}

export function haptic(ms = 12): void {
  if (typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
    }
  }
}
