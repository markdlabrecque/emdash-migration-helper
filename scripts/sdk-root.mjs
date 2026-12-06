import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
export function sdkRoot(fallback){
 const index=process.argv.indexOf('--sdk-dir');
 if(index<0){return fallback;}
 const value=process.argv[index+1];
 if(!value||value.startsWith('--')){throw new Error('EXPLICIT_SDK_DIRECTORY_REQUIRED');}
 return pathToFileURL(resolve(value)+sep);
}
