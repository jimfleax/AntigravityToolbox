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
  colors = ['#4285F4 0%', '#EA4335 33%', '#FBBC05 66%', '#34A853 100%'],
  animate = false,
  animationSpeed = 6,
  showBorder = false
}) {
  const gradientStyle = {
    backgroundImage: `linear-gradient(to right, ${colors.join(', ')})`,
    backgroundSize: animate ? '200% auto' : '100% 100%',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    ...(animate ? { animationDuration: `${animationSpeed}s` } : { animation: 'none' })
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
