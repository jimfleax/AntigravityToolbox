import { cn } from '../../lib/utils.js';

/**
 * GradientText Component from React Bits
 * Supports animated color cycling via background-clip: text
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children
 * @param {string} [props.className]
 * @param {string[]} [props.colors] - Array of hex/rgb color strings
 * @param {number} [props.animationSpeed=6] - Duration in seconds
 * @param {boolean} [props.showBorder=false]
 */
export function GradientText({
  children,
  className = '',
  colors = ['#4285F4', '#EA4335', '#FBBC05', '#34A853', '#4285F4'],
  animate = true,
  animationSpeed = 6,
  showBorder = false
}) {
  const effectiveColors =
    animate && colors.length > 1 && colors[0] !== colors[colors.length - 1]
      ? [...colors, colors[0]]
      : colors;

  const gradientStyle = {
    backgroundImage: `linear-gradient(to right, ${effectiveColors.join(', ')})`,
    backgroundSize: animate ? '300% 100%' : '100% 100%',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    color: 'transparent',
    ...(animate
      ? {
          animation: `gradient-animation ${animationSpeed}s ease infinite`,
          animationDuration: `${animationSpeed}s`
        }
      : { animation: 'none' })
  };

  return (
    <span className={cn('animated-gradient-text inline-flex items-center px-2 py-0.5', className)}>
      {showBorder && (
        <span
          className="absolute inset-0 rounded-lg p-[1px] -z-10 opacity-70"
          style={gradientStyle}
        />
      )}
      <span
        className={cn('text-content font-extrabold px-1 tracking-wide', animate && 'is-animated')}
        style={gradientStyle}
      >
        {children}
      </span>
    </span>
  );
}
