import { extractSignature } from '@signpdf/utils';
import forge from 'node-forge';

const sample = Buffer.from('hello');

// We need an actual signed PDF to parse... I'll build an endpoint instead to test it via the UI if needed
