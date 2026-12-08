import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript';
import ts from 'typescript';

const approvalProperty = '#/components/schemas/api-final-approval/properties/approval/properties/';

export async function generateApiSchema(source: URL): Promise<string> {
  const schema = await openapiTS(source, {
    transformProperty(property, definition) {
      // The library references fields on an approval, while the full approval can be null.
      if (
        !('$ref' in definition) ||
        typeof definition.$ref !== 'string' ||
        !definition.$ref.startsWith(approvalProperty)
      )
        return;
      const type = property.type;
      if (!type || !ts.isIndexedAccessTypeNode(type)) return;
      return ts.factory.updatePropertySignature(
        property,
        property.modifiers,
        property.name,
        property.questionToken,
        ts.factory.updateIndexedAccessTypeNode(
          type,
          ts.factory.createTypeReferenceNode('NonNullable', [type.objectType]),
          type.indexType,
        ),
      );
    },
  });
  return COMMENT_HEADER + astToString(schema);
}
