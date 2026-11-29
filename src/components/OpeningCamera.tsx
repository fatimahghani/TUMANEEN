import React from 'react';
import './OpeningCamera.css';

interface OpeningCameraProps {
  home: React.ReactNode;
  children: React.ReactNode;
}

// Keep the landing scene and project showcase in the natural document flow.
export const OpeningCamera: React.FC<OpeningCameraProps> = ({ home, children }) => (
  <div className="tm-camera-sequence" data-camera-mode="native">
    <div id="home" className="tm-camera-home">{home}</div>
    <div className="tm-camera-projects">{children}</div>
  </div>
);
