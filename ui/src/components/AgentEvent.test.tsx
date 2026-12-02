import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { inlineImage, PartContent } from './AgentEvent';

const png = 'iVBORw0KGgo=';

describe('inlineImage', () => {
  it('makes a data URL of an image part\'s inline bytes', () => {
    expect(inlineImage({ kind: 'file', mediaType: 'image/png', bytes: png })).toBe(`data:image/png;base64,${png}`);
    expect(inlineImage({ kind: 'file', mediaType: 'Image/JPEG; q=1', bytes: '/9j/' })).toBe('data:image/jpeg;base64,/9j/');
    expect(inlineImage({ kind: 'file', mediaType: 'image/webp', bytes: 'ab-_\ncd==' })).toBe('data:image/webp;base64,ab+/cd==');
  });

  it('leaves other parts alone', () => {
    expect(inlineImage({ kind: 'file', mediaType: 'image/png', url: 'https://x/a.png' })).toBeUndefined();
    expect(inlineImage({ kind: 'file', mediaType: 'application/pdf', bytes: png })).toBeUndefined();
    expect(inlineImage({ kind: 'file', mediaType: 'text/html', bytes: png })).toBeUndefined();
    expect(inlineImage({ kind: 'file', bytes: png })).toBeUndefined();
    expect(inlineImage({ kind: 'file', mediaType: 'image/png', bytes: 'not base64!' })).toBeUndefined();
  });

  it('builds the URL from the media type without its parameters', () => {
    expect(inlineImage({ kind: 'file', mediaType: 'image/png;base64,x"', bytes: png })).toBe(`data:image/png;base64,${png}`);
  });
});

describe('PartContent', () => {
  it('shows an inline image under the file\'s name, and says when the browser can\'t show it', () => {
    render(<PartContent part={{ kind: 'file', name: 'chart.png', mediaType: 'image/png', bytes: png }} />);
    expect(screen.getByText('chart.png')).toBeInTheDocument();
    const img = screen.getByRole('img', { name: 'chart.png' });
    expect(img).toHaveAttribute('src', `data:image/png;base64,${png}`);
    fireEvent.error(img);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(/couldn't show this image/)).toBeInTheDocument();
  });

  it('links an image given by URL without loading it', () => {
    render(<PartContent part={{ kind: 'file', name: 'a.png', mediaType: 'image/png', url: 'https://x/a.png' }} />);
    expect(screen.getByRole('link', { name: 'a.png' })).toHaveAttribute('href', 'https://x/a.png');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
