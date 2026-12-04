#include <stddef.h>
#include <ctype.h>
// Validates a filename key only; it does not verify document authenticity.
int museum_is_safe_asset_key(const char *value, size_t length) {
  if(value==NULL || length==0 || length>80) return 0;
  for(size_t i=0;i<length;++i){unsigned char c=(unsigned char)value[i];if(!(isalnum(c)||c=='-'||c=='_'))return 0;} return 1;
}
