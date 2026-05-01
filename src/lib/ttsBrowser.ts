'use client';

type SpeakOptions = {
  voice?: string;
  speed?: number;
};

let currentAudio: HTMLAudioElement | null = null;
let currentUrl: string | null = null;

export function stopSpeech(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * 解锁移动端浏览器的音频播放权限。
 * 移动端浏览器（尤其是 iOS Safari）要求首次 Audio 播放必须由用户手势触发。
 * 在用户第一次点击时调用此函数，可以"解锁"后续的自动播放能力。
 */
let audioUnlocked = false;

export function unlockMobileAudio(): void {
  if (audioUnlocked) return;
  if (typeof window === 'undefined') return;

  try {
    // 创建一个静音的 Audio 元素并播放，以解锁音频上下文
    const silentAudio = new Audio();
    silentAudio.src = 'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAABhgC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7//////////////////////////////////////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAABhkVHmKQAAAAAAAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAABhgC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7//////////////////////////////////////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAABhkVHmKQAAAAAAAAAAAAAAAAAAAAA';
    silentAudio.play().then(() => {
      audioUnlocked = true;
      silentAudio.remove();
    }).catch(() => {
      // 解锁失败，后续播放会 fallback 到 SpeechSynthesis
    });
  } catch {
    // 忽略
  }
}

export async function speakText(text: string, opts: SpeakOptions = {}): Promise<void> {
  const input = (text || '').trim();
  if (!input) return;

  // 每次调用 speakText 时尝试解锁移动端音频
  // 这确保了首次用户交互时（如点击发音按钮）音频权限被正确获取
  unlockMobileAudio();

  stopSpeech();

  // 优先使用服务端 Edge TTS（音质更稳定），失败后 fallback 到浏览器原生 TTS
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input,
        voice: opts.voice,
        speed: opts.speed,
        response_format: 'mp3',
      }),
    });

    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentAudio = audio;
      currentUrl = url;

      // 移动端 audio.play() 可能抛出 NotAllowedError（需要用户交互）
      // 必须捕获这个错误，否则无法 fallback 到 SpeechSynthesis
      try {
        await audio.play();
      } catch (playError: any) {
        // NotAllowedError: 移动端浏览器禁止自动播放
        // 清理并 fallback 到浏览器 TTS
        stopSpeech();
        throw playError;
      }

      audio.addEventListener(
        'ended',
        () => {
          stopSpeech();
        },
        { once: true }
      );

      // iOS Safari 的 Audio 在后台或锁屏时会暂停，监听 pause 事件处理
      audio.addEventListener('pause', () => {
        // 如果不是我们主动 stop 的，可能是系统暂停了
        if (currentAudio === audio && !audio.ended) {
          // 音频被系统中断，不做额外处理
        }
      });

      return;
    }
  } catch {
    // 服务端 TTS 失败或播放被拒绝，fallback 到浏览器 TTS
  }

  // Fallback: 浏览器原生 SpeechSynthesis
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const utterance = new SpeechSynthesisUtterance(input);
      utterance.lang = 'en-US';
      if (opts.speed) {
        utterance.rate = Math.min(2, Math.max(0.5, opts.speed));
      }

      // iOS Safari bug: speechSynthesis 可能处于 "pending" 状态卡住
      // 先 cancel 再 speak 可以解决部分情况
      window.speechSynthesis.cancel();

      // iOS Safari 另一个 bug: 语音列表可能还没加载完
      // 确保有可用语音后再 speak
      const trySpeak = () => {
        window.speechSynthesis.speak(utterance);
      };

      if (window.speechSynthesis.getVoices().length > 0) {
        trySpeak();
      } else {
        // 等待语音列表加载
        const onVoicesChanged = () => {
          window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
          trySpeak();
        };
        window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);

        // 安全超时：1秒后如果还没加载完，直接尝试（可能用默认语音）
        setTimeout(() => {
          window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
          if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
            trySpeak();
          }
        }, 1000);
      }
    } catch {
      // SpeechSynthesis 也不可用，完全静默
    }
  }
}
