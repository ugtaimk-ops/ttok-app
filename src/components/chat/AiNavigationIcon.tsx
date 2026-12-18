import type {ComponentProps} from 'react';
import aiLogo from '../../assets/ddok-ai-logo.png';

// Reuse the supplied logo silhouette with the navigation's current color.
export default function AiNavigationIcon({style,...props}:ComponentProps<'span'>){
  return <span {...props} style={{display:'inline-block',backgroundColor:'currentColor',
    maskImage:`url("${aiLogo}")`,WebkitMaskImage:`url("${aiLogo}")`,
    maskSize:'150% 150%',WebkitMaskSize:'150% 150%',
    maskPosition:'center',WebkitMaskPosition:'center',
    maskRepeat:'no-repeat',WebkitMaskRepeat:'no-repeat',...style}}/>;
}
