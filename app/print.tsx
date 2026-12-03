'use client';
export const Print = ({ label }: { label: string }) => <button onClick={() => window.print()}>{label}</button>;
