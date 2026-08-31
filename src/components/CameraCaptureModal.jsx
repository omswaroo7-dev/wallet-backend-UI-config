import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, VideoOff, X } from 'lucide-react';
import { captureVideoFrame } from '@/profile/localProfilePhoto';

function cameraMessage(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera permission denied. You can choose a photo from files instead.';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'No camera detected. You can choose a photo from files instead.';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'Camera is already in use or unavailable to WALLET.';
  return 'Camera initialization failed. You can choose a photo from files instead.';
}

export default function CameraCaptureModal({ open, onCancel, onUsePhoto }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [state, setState] = useState('idle');
  const [captured, setCaptured] = useState('');
  const [error, setError] = useState('');

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) for (const track of stream.getTracks()) track.stop();
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const startCamera = useCallback(async () => {
    stopStream(); setCaptured(''); setError(''); setState('requesting');
    if (!navigator.mediaDevices?.getUserMedia) { setState('error'); setError('Camera access is not supported in this environment.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      streamRef.current = stream;
      if (!videoRef.current) { stopStream(); return; }
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setState('live');
    } catch (cameraError) { stopStream(); setState('error'); setError(cameraMessage(cameraError)); }
  }, [stopStream]);

  useEffect(() => {
    if (open) void startCamera();
    else { stopStream(); setCaptured(''); setState('idle'); setError(''); }
    return stopStream;
  }, [open, startCamera, stopStream]);

  if (!open) return null;
  const close = () => { stopStream(); onCancel(); };
  const capture = () => {
    try { const photo = captureVideoFrame(videoRef.current); stopStream(); setCaptured(photo); setState('captured'); }
    catch (captureError) { setError(captureError instanceof Error ? captureError.message : 'Photo capture failed.'); }
  };
  const usePhoto = () => { if (!captured) return; stopStream(); onUsePhoto(captured); };

  return <div className="camera-modal-layer" role="presentation">
    <section className="camera-modal" role="dialog" aria-modal="true" aria-label="Take profile photo">
      <header><div><Camera size={20} /><span><strong>Take profile photo</strong><small>Camera stays local and turns off after capture or close.</small></span></div><button type="button" onClick={close} aria-label="Close camera"><X size={19} /></button></header>
      <div className="camera-stage">
        {!captured && <video ref={videoRef} muted playsInline aria-label="Live camera preview" />}
        {captured && <img src={captured} alt="Captured profile preview" />}
        {state === 'requesting' && <div className="camera-overlay"><RefreshCw size={24} className="spin-slow" /><strong>Requesting camera…</strong></div>}
        {state === 'error' && <div className="camera-overlay camera-error"><VideoOff size={28} /><strong>Camera unavailable</strong><p>{error}</p></div>}
      </div>
      <footer>
        {state === 'live' && <button className="camera-primary" type="button" onClick={capture}><Camera size={17} />Capture</button>}
        {state === 'captured' && <><button type="button" onClick={() => void startCamera()}><RefreshCw size={17} />Retake</button><button className="camera-primary" type="button" onClick={usePhoto}><Check size={17} />Use photo</button></>}
        {state === 'error' && <button type="button" onClick={() => void startCamera()}><RefreshCw size={17} />Try again</button>}
        <button type="button" onClick={close}>Cancel</button>
      </footer>
    </section>
  </div>;
}
