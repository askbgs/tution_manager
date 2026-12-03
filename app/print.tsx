'use client';
import { Icon } from './icons';
export const Print = ({ label }: { label: string }) => <button type="button" onClick={() => window.print()}><Icon name="printer" />{label}</button>;
